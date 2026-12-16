/**
 * A deliberately small, deterministic teaching shell. All state is in this object;
 * no command is passed to the OS, JavaScript evaluator, Python runner or network.
 */
const HOME = '/home/learner';
const MAX_FILES = 200;
const MAX_CONTENT = 100000;
const MAX_LINE = 4096;
const MAX_OUTPUT = 16000;
const MAX_HISTORY = 80;

const COMMAND_HELP = {
  help: 'help [команда] — справка по тренажёру.',
  pwd: 'pwd — показать текущий каталог.',
  ls: 'ls [-a] [-l] [путь...] — содержимое каталога; -a показывает скрытые имена, -l — учебные права и размер.',
  cd: 'cd [каталог] — перейти в каталог. Без пути возвращает в /home/learner.',
  mkdir: 'mkdir [-p] путь... — создать каталог. -p создаёт недостающие родительские каталоги.',
  touch: 'touch файл... — создать пустой файл, не меняя содержимое существующего.',
  cat: 'cat [файл...] — прочитать файлы. Без файлов принимает текст из конвейера.',
  head: 'head [-n число] [файл] — первые строки, по умолчанию 10. Поддержан один файл или ввод из конвейера.',
  tail: 'tail [-n число] [файл] — последние строки, по умолчанию 10. Поддержан один файл или ввод из конвейера.',
  echo: 'echo [-n] текст... — вывести текст. -n убирает завершающий перевод строки.',
  cp: 'cp [-r] источник назначение — копировать файл; -r копирует каталог в новый каталог. Слияние каталогов не поддерживается.',
  mv: 'mv источник назначение — переместить или переименовать файл/каталог.',
  rm: 'rm [-r] [-f] путь... — удалить виртуальный файл. -r нужен для каталога, -f допускает отсутствующий путь.',
  grep: 'grep [-i] [-n] [-c] [-v] [-F] шаблон [файл...] — поиск строк. Поддержаны текст, якоря ^ и $, альтернативы |. -F ищет весь шаблон буквально. Другие регулярные выражения отклоняются.',
  rg: 'rg [-i] [-n] [-c] [-v] [-F] шаблон [путь...] — тот же учебный поиск; каталоги обходятся рекурсивно, скрытые имена пропускаются.',
  find: 'find [путь] [-type f|d] [-name "шаблон"] [-maxdepth число] — найти пути. В -name поддержаны * и ?.',
  wc: 'wc [-l] [-w] [-c] [-m] [файл...] — число переводов строк, слов, байтов UTF-8 или символов; без флагов — строки, слова, байты.',
  sort: 'sort [-r] [-n] [-u] [файл...] — сортировать строки; -r обратно, -n по числу в начале, -u без повторов.',
  uniq: 'uniq [-c] [-d] [-u] [файл] — соседние одинаковые строки; -c считает, -d оставляет повторяющиеся, -u — одиночные.',
  chmod: 'chmod режим путь... — учебные права, например chmod 600 report.txt. Режим — три восьмеричные цифры.',
  whoami: 'whoami — показать учебного пользователя learner.',
  history: 'history — показать до 80 последних команд.',
  clear: 'clear — очистить экран; файлы и история сохраняются.'
};

export const HELP = `Учебный терминал КодЛиса\n\n${Object.values(COMMAND_HELP).join('\n')}\n\nРаботают одинарные и двойные кавычки, пути . и .., ~, конвейер | и перенаправления > / >> в конце команды. Для имён, начинающихся с -, используй -- после команды.\n\nЭто ограниченная модель: только виртуальный /home/learner, один пользователь, без настоящих программ, служб и сети. Права проверяются для владельца; группы и ACL не моделируются. Установка apt, Git, Python, sudo и системные команды выполняются в лаборатории на ПК. Переменные, подстановка команд, &&, ;, ввод < и разворачивание шаблонов оболочкой не поддерживаются. Для поиска имён используй find -name.\n\nЛимиты: 200 объектов, 100 000 символов содержимого, 80 команд истории. Одна строка — до 4096 символов, до 8 команд в конвейере. При ошибке изменения этой команды отменяются.`;

class ShellError extends Error {}
const fail = message => { throw new ShellError(message); };
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const basename = path => path.slice(path.lastIndexOf('/') + 1);
const parent = path => path.slice(0, path.lastIndexOf('/')) || '/';
const below = (path, directory) => path === directory || path.startsWith(directory + '/');
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const defaultMode = type => type === 'dir' ? '755' : '644';
const validMode = mode => typeof mode === 'string' && /^[0-7]{3}$/.test(mode);

function resolvePath(input, cwd = HOME) {
  if (typeof input !== 'string' || !input || input.length > 512 || /[\u0000-\u001f\u007f]/.test(input)) fail('Некорректный путь: используй имя длиной до 512 символов без управляющих символов.');
  if (input === '~') input = HOME;
  else if (input.startsWith('~/')) input = HOME + input.slice(1);
  else if (input.startsWith('~')) fail('Поддерживается только ~ текущего учебного пользователя.');
  const parts = (input.startsWith('/') ? input : `${cwd}/${input}`).split('/');
  const clean = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') clean.pop();
    else clean.push(part);
  }
  const result = '/' + clean.join('/');
  if (!below(result, HOME)) fail('Путь за границей тренажёра. Учебная область: /home/learner.');
  if (result.length > 512) fail('Путь слишком длинный. Максимум — 512 символов.');
  return result;
}

function entry(type, content = '', mode = defaultMode(type)) {
  return type === 'dir' ? { type: 'dir', mode } : { type: 'file', content, mode };
}

/** Restore only bounded, valid virtual data from a backup. */
export function sanitizeTerminal(raw) {
  const files = { [HOME]: entry('dir') };
  const input = plainObject(raw) ? raw : {};
  let size = 0;
  if (plainObject(input.files)) {
    const keys = Object.keys(input.files).slice(0, MAX_FILES * 3).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
    for (const key of keys) {
      let path;
      try { path = resolvePath(key); } catch { continue; }
      if (path !== key) continue;
      const source = input.files[key];
      if (!plainObject(source) || !['file', 'dir'].includes(source.type)) continue;
      if (path === HOME) {
        if (source.type === 'dir') files[HOME].mode = validMode(source.mode) ? source.mode : '755';
        continue;
      }
      const missing = [];
      let base = parent(path), blocked = false;
      while (base !== HOME) {
        if (own(files, base)) {
          if (files[base].type !== 'dir') blocked = true;
          break;
        }
        missing.unshift(base);
        base = parent(base);
      }
      if (blocked || Object.keys(files).length + missing.length + 1 > MAX_FILES) continue;
      for (const directory of missing) files[directory] = entry('dir');
      const mode = validMode(source.mode) ? source.mode : defaultMode(source.type);
      const content = source.type === 'file' && typeof source.content === 'string' ? source.content.slice(0, MAX_CONTENT - size) : '';
      files[path] = entry(source.type, content, mode);
      size += content.length;
    }
  }
  let cwd = HOME;
  try {
    const proposed = resolvePath(input.cwd || HOME);
    if (files[proposed]?.type === 'dir') cwd = proposed;
  } catch { /* Invalid imported current path falls back to the virtual home. */ }
  const history = Array.isArray(input.history) ? input.history.filter(line => typeof line === 'string' && line.trim()).slice(-MAX_HISTORY).map(line => line.slice(0, MAX_LINE)) : [];
  return { version: 1, cwd, files, history, lastExit: Number.isInteger(input.lastExit) && input.lastExit >= 0 && input.lastExit <= 255 ? input.lastExit : 0 };
}

export function createTerminal(seed = {}) {
  return sanitizeTerminal({ ...seed, history: [], lastExit: 0 });
}

function permitted(node, bit) {
  return (Number(node.mode[0]) & bit) === bit;
}

function traverse(session, path) {
  let current = parent(path);
  const ancestors = [];
  while (below(current, HOME)) {
    ancestors.unshift(current);
    if (current === HOME) break;
    current = parent(current);
  }
  for (const directory of ancestors) {
    const node = session.files[directory];
    if (!node) fail(`Каталог не найден: ${directory}`);
    if (node.type !== 'dir') fail(`Это не каталог: ${directory}`);
    if (!permitted(node, 1)) fail(`Нет права прохода через каталог: ${directory}. Проверь chmod.`);
  }
}

function requireNode(session, path, type) {
  traverse(session, path);
  const node = session.files[path];
  if (!node) fail(`Путь не найден: ${path}`);
  if (type && node.type !== type) fail(type === 'dir' ? `Это не каталог: ${path}` : `Это каталог, а нужен файл: ${path}`);
  return node;
}

function requireParentWrite(session, path) {
  const dir = requireNode(session, parent(path), 'dir');
  if (!permitted(dir, 3)) fail(`Нет права записи и прохода в каталог: ${parent(path)}.`);
}

function readFile(session, value) {
  const path = resolvePath(value, session.cwd);
  const node = requireNode(session, path, 'file');
  if (!permitted(node, 4)) fail(`Нет права чтения файла: ${path}. Владелец может изменить режим через chmod.`);
  return node.content;
}

function writeFile(session, value, content, append = false) {
  const path = resolvePath(value, session.cwd);
  traverse(session, path);
  const existing = session.files[path];
  if (existing) {
    if (existing.type !== 'file') fail(`Нельзя записать текст в каталог: ${path}`);
    if (!permitted(existing, 2)) fail(`Нет права записи файла: ${path}. Проверь chmod.`);
  } else requireParentWrite(session, path);
  session.files[path] = entry('file', (append ? existing?.content || '' : '') + content, existing?.mode || '644');
}

function assertBounds(session) {
  const nodes = Object.values(session.files);
  if (nodes.length > MAX_FILES) fail('Достигнут лимит тренажёра: не больше 200 файлов и каталогов.');
  if (nodes.reduce((total, node) => total + (node.content?.length || 0), 0) > MAX_CONTENT) fail('Достигнут лимит содержимого: 100 000 символов.');
}

function substitutionAt(line, index, quoted) {
  return line[index] === '`' || (line[index] === '$' && (/[A-Za-z0-9_({?!*@#$-]/.test(line[index + 1] || '') || (!quoted && ['"', "'"].includes(line[index + 1]))));
}

function tokenize(line) {
  const tokens = [];
  let word = '', started = false, quote = null, wildcard = false;
  const flush = () => { if (started) tokens.push({ type: 'word', value: word, wildcard }); word = ''; started = false; wildcard = false; };
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
      continue;
    }
    if (quote === '"') {
      if (char === '"') { quote = null; continue; }
      if (char === '\\') {
        if (i + 1 >= line.length) fail('Незавершённое экранирование.');
        const next = line[i + 1];
        if ('"\\$`'.includes(next)) { word += next; i++; }
        else word += char;
        continue;
      }
      if (substitutionAt(line, i, true)) fail('Подстановка переменных и команд здесь не поддерживается. Для буквального текста используй одинарные кавычки.');
      word += char;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; started = true; continue; }
    if (char === '\\') {
      if (i + 1 >= line.length) fail('Незавершённое экранирование.');
      started = true; word += line[++i]; continue;
    }
    if (/\s/.test(char)) { flush(); continue; }
    if (char === '#' && !started) break;
    if (substitutionAt(line, i, false)) fail('Подстановка переменных и команд здесь не поддерживается. Для буквального текста используй одинарные кавычки.');
    if (char === ';' || char === '&') fail('Разделители ;, & и && не поддерживаются. Выполняй команды по одной строке.');
    if (char === '<') fail('Ввод через < здесь не поддерживается. Используй cat файл | команда.');
    if (char === '|' || char === '>') {
      if (char === '>' && started && /^\d+$/.test(word)) fail('Перенаправление номера потока (например 2>) здесь не поддерживается. Используй обычное > или >>.');
      flush();
      if (char === '|' && line[i + 1] === '|') fail('Оператор || не поддерживается. Выполняй команды по одной строке.');
      if (char === '>' && line[i + 1] === '>') { tokens.push({ type: 'redirect', value: '>>' }); i++; }
      else tokens.push({ type: char === '|' ? 'pipe' : 'redirect', value: char });
      continue;
    }
    if (char === '*' || char === '?') wildcard = true;
    word += char; started = true;
  }
  if (quote) fail('Кавычки не закрыты.');
  flush();
  if (tokens.length > 160) fail('Слишком много аргументов в одной команде.');
  return tokens;
}

function parseLine(line) {
  const tokens = tokenize(line);
  const commands = [[]];
  let redirect = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'word') {
      if (token.wildcard && !(commands.at(-1)[0] === 'find' && commands.at(-1).at(-1) === '-name')) fail('Разворачивание * и ? оболочкой не поддерживается. Используй find -name или заключи буквальный текст в кавычки.');
      commands.at(-1).push(token.value);
    }
    else if (token.type === 'pipe') {
      if (!commands.at(-1).length) fail('В конвейере пропущена команда.');
      commands.push([]);
      if (commands.length > 8) fail('В одном конвейере допускается до 8 команд.');
    } else {
      if (redirect || !commands.at(-1).length || tokens[i + 1]?.type !== 'word' || i + 2 !== tokens.length) fail('Перенаправление > или >> должно стоять в конце, перед одним именем файла.');
      if (tokens[i + 1].wildcard) fail('Для перенаправления укажи одно имя файла без шаблона * или ?.');
      redirect = { path: tokens[i + 1].value, append: token.value === '>>' };
      i++;
    }
  }
  if (!commands.at(-1).length && (commands.length > 1 || redirect)) fail('В конце конвейера нужна команда.');
  return { commands: commands[0].length ? commands : [], redirect };
}

function options(args, allowed = '') {
  const flags = new Set(), values = [];
  let ended = false;
  for (const arg of args) {
    if (!ended && arg === '--') { ended = true; continue; }
    if (!ended && arg.startsWith('-') && arg !== '-') {
      if (arg.startsWith('--')) fail(`Неподдерживаемый флаг: ${arg}. Посмотри help.`);
      for (const flag of arg.slice(1)) {
        if (!allowed.includes(flag)) fail(`Неподдерживаемый флаг: -${flag}. Посмотри help.`);
        flags.add(flag);
      }
    } else values.push(arg);
  }
  return { flags, values };
}

const linesOf = text => text === '' ? [] : text.replace(/\n$/, '').split('\n');
const linesOutput = lines => lines.length ? lines.join('\n') + '\n' : '';
function contents(session, values, stdin) {
  let size = 0;
  const chunks = [];
  for (const path of values.length ? values : ['-']) {
    const text = path === '-' ? stdin : readFile(session, path);
    size += text.length;
    if (size > MAX_CONTENT) fail('Промежуточный текст превышает 100 000 символов. Выбери меньше файлов.');
    chunks.push(text);
  }
  return chunks.join('');
}
function requireCount(values, min, max, command) {
  if (values.length < min || values.length > max) fail(COMMAND_HELP[command]);
}
function modeText(node) {
  return (node.type === 'dir' ? 'd' : '-') + [...node.mode].map(n => [4, 2, 1].map((bit, i) => Number(n) & bit ? 'rwx'[i] : '-').join('')).join('');
}
function listChildren(session, path, hidden) {
  return Object.keys(session.files).filter(key => key !== path && parent(key) === path && (hidden || !basename(key).startsWith('.'))).sort();
}

function buildMatcher(pattern, flags) {
  if (pattern.length > 256) fail('Шаблон поиска слишком длинный. Максимум — 256 символов.');
  const lower = flags.has('i'), transform = text => lower ? text.toLocaleLowerCase('ru') : text;
  if (flags.has('F')) {
    const needle = transform(pattern);
    return line => transform(line).includes(needle);
  }
  const alternatives = [];
  let current = '', start = false, end = false, escaped = false;
  const finish = () => { alternatives.push({ text: transform(current), start, end }); current = ''; start = false; end = false; };
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (escaped) {
      if (!'\\.*+?()[]{}^$|'.includes(char)) fail('Это экранирование не поддерживается. Используй -F для буквального поиска или экранируй только специальный символ.');
      current += char; escaped = false; continue;
    }
    if (char === '\\') { escaped = true; continue; }
    if (char === '|') { finish(); continue; }
    if (char === '^' && !current && !start) { start = true; continue; }
    if (char === '$' && (i === pattern.length - 1 || pattern[i + 1] === '|')) { end = true; continue; }
    if ('.*+?()[]{}^$'.includes(char)) fail('Этот шаблон сложнее поддерживаемого: доступны текст, ^, $ и |. Для буквальных спецсимволов добавь -F.');
    current += char;
  }
  if (escaped) fail('В шаблоне поиска не завершено экранирование.');
  finish();
  if (alternatives.length > 12) fail('В поиске допускается до 12 альтернатив.');
  return line => {
    const text = transform(line);
    return alternatives.some(part => part.start && part.end ? text === part.text : part.start ? text.startsWith(part.text) : part.end ? text.endsWith(part.text) : text.includes(part.text));
  };
}

function nameMatches(text, pattern) {
  if (pattern.length > 128 || /[\[\]{}]/.test(pattern)) fail('В find -name поддержаны только буквальный текст, * и ?.');
  let i = 0, j = 0, star = -1, mark = 0;
  while (i < text.length) {
    if (j < pattern.length && (pattern[j] === '?' || pattern[j] === text[i])) { i++; j++; }
    else if (pattern[j] === '*') { star = j++; mark = i; }
    else if (star >= 0) { j = star + 1; i = ++mark; }
    else return false;
  }
  while (pattern[j] === '*') j++;
  return j === pattern.length;
}

function execute(session, words, stdin, piped) {
  const [command, ...args] = words;
  const result = output => ({ output, exitCode: 0 });
  if (!own(COMMAND_HELP, command)) {
    if (['sudo', 'apt', 'apt-get', 'dnf', 'pacman', 'brew', 'pip', 'pip3', 'python', 'python3', 'git', 'docker', 'nmap', 'curl', 'systemctl', 'ssh', 'bash', 'sh', 'wget', 'node'].includes(command)) fail(`${command} запускается в настоящем терминале на ПК. Здесь учебная файловая система; установка программ, сеть и выполнение скриптов не имитируются. Открой карточку инструмента в Мастерской.`);
    fail(`Команда не поддерживается: ${command || '(пустая)'}. Введи help для списка команд.`);
  }
  if (command === 'help') {
    requireCount(args, 0, 1, command);
    if (args.length && !own(COMMAND_HELP, args[0])) fail(`Нет справки для ${args[0]}. Введи help.`);
    return result((args.length ? COMMAND_HELP[args[0]] : HELP) + '\n');
  }
  if (['pwd', 'whoami', 'history', 'clear'].includes(command)) {
    requireCount(args, 0, 0, command);
    if (command === 'pwd') return result(session.cwd + '\n');
    if (command === 'whoami') return result('learner\n');
    if (command === 'history') return result(linesOutput(session.history.map((line, i) => `${String(i + 1).padStart(3, ' ')}  ${line}`)));
    return { output: '', exitCode: 0, clear: true };
  }
  if (command === 'echo') {
    let values = args, newline = true;
    if (args[0] === '-n') { values = args.slice(1); newline = false; }
    else if (args[0]?.startsWith('-')) fail('echo поддерживает только флаг -n. Для текста, начинающегося с -, используй отдельное слово перед ним.');
    return result(values.join(' ') + (newline ? '\n' : ''));
  }
  if (command === 'cd') {
    const { values } = options(args);
    requireCount(values, 0, 1, command);
    const path = resolvePath(values[0] || HOME, session.cwd), node = requireNode(session, path, 'dir');
    if (!permitted(node, 1)) fail(`Нет права прохода в каталог: ${path}. Проверь chmod.`);
    session.cwd = path;
    return result('');
  }
  if (command === 'ls') {
    const { values, flags } = options(args, 'al');
    const paths = values.length ? values : ['.'];
    const blocks = paths.map(value => {
      const path = resolvePath(value, session.cwd), node = requireNode(session, path);
      let entries;
      if (node.type === 'dir') {
        if (!permitted(node, 5)) fail(`Для просмотра каталога нужны права чтения и прохода: ${path}.`);
        entries = listChildren(session, path, flags.has('a')).map(key => [basename(key), session.files[key]]);
        if (flags.has('a')) entries.unshift(['.', node], ['..', session.files[parent(path)] || session.files[HOME]]);
      } else entries = [[basename(path), node]];
      const output = linesOutput(entries.map(([name, item]) => flags.has('l') ? `${modeText(item)} learner ${item.type === 'file' ? item.content.length : 0} ${name}` : name));
      return paths.length > 1 ? `${value}:\n${output}` : output;
    });
    return result(blocks.join('\n'));
  }
  if (command === 'mkdir') {
    const { values, flags } = options(args, 'p');
    requireCount(values, 1, 100, command);
    for (const value of values) {
      const path = resolvePath(value, session.cwd);
      if (session.files[path]) {
        if (flags.has('p') && session.files[path].type === 'dir') { requireNode(session, path, 'dir'); continue; }
        fail(`Путь уже существует: ${path}`);
      }
      const needed = [path];
      if (flags.has('p')) {
        let next = parent(path);
        while (!session.files[next] && below(next, HOME)) { needed.unshift(next); next = parent(next); }
      }
      for (const directory of needed) { requireParentWrite(session, directory); session.files[directory] = entry('dir'); }
    }
    return result('');
  }
  if (command === 'touch') {
    const { values } = options(args);
    requireCount(values, 1, 100, command);
    for (const value of values) {
      const path = resolvePath(value, session.cwd);
      if (session.files[path]) requireNode(session, path, 'file');
      else writeFile(session, value, '');
    }
    return result('');
  }
  if (command === 'cat') {
    const { values } = options(args);
    return result(contents(session, values, stdin));
  }
  if (command === 'head' || command === 'tail') {
    let count = 10, ended = false;
    const values = [];
    for (let i = 0; i < args.length; i++) {
      if (!ended && args[i] === '--') { ended = true; continue; }
      if (!ended && args[i] === '-n') {
        const value = args[++i];
        if (!/^\d{1,5}$/.test(value || '') || Number(value) > 10000) fail('-n требует число от 0 до 10000.');
        count = Number(value);
      } else if (!ended && args[i].startsWith('-') && args[i] !== '-') fail(`Неподдерживаемый флаг: ${args[i]}. Используй -n число.`);
      else values.push(args[i]);
    }
    requireCount(values, 0, 1, command);
    const text = contents(session, values, stdin), lines = linesOf(text);
    const chosen = count === 0 ? [] : command === 'head' ? lines.slice(0, count) : lines.slice(-count);
    const newline = chosen.length > 0 && (text.endsWith('\n') || (command === 'head' && count < lines.length));
    return result(chosen.join('\n') + (newline ? '\n' : ''));
  }
  if (command === 'cp' || command === 'mv') {
    const { values, flags } = options(args, command === 'cp' ? 'r' : '');
    requireCount(values, 2, 2, command);
    const from = resolvePath(values[0], session.cwd), source = requireNode(session, from);
    let to = resolvePath(values[1], session.cwd);
    if (session.files[to]?.type === 'dir') to += '/' + basename(from);
    if (from === HOME && command === 'mv') fail('Нельзя переместить корень учебной области.');
    if (from === to || (source.type === 'dir' && below(to, from))) fail('Источник и назначение совпадают или каталог помещается внутрь себя.');
    requireParentWrite(session, to);
    const existing = session.files[to];
    if (existing?.type === 'dir' || (existing && source.type === 'dir')) fail('Назначение уже существует. Для каталога выбери новое имя; слияние каталогов здесь не поддерживается.');
    if (command === 'cp' && source.type === 'dir' && !flags.has('r')) fail('Для копирования каталога используй cp -r.');
    if (command === 'cp' && existing && !permitted(existing, 2)) fail(`Нет права записи назначения: ${to}.`);
    if (command === 'mv') requireParentWrite(session, from);
    const paths = Object.keys(session.files).filter(path => below(path, from)).sort();
    for (const path of paths) {
      const node = session.files[path];
      if (command === 'cp') {
        requireNode(session, path);
        if (!permitted(node, node.type === 'dir' ? 5 : 4)) fail(`Нет права чтения источника: ${path}.`);
      }
      const destination = to + path.slice(from.length);
      if (destination.length > 512) fail('После копирования путь будет слишком длинным.');
      session.files[destination] = { ...node, ...(command === 'cp' && path === from && existing ? { mode: existing.mode } : {}) };
    }
    if (command === 'mv') {
      for (const path of paths) delete session.files[path];
      if (below(session.cwd, from)) session.cwd = to + session.cwd.slice(from.length);
    }
    return result('');
  }
  if (command === 'rm') {
    const { values, flags } = options(args, 'rf');
    if (!values.length && flags.has('f')) return result('');
    requireCount(values, 1, 100, command);
    for (const value of values) {
      const path = resolvePath(value, session.cwd);
      if (path === HOME) fail('Корень учебной области удалить нельзя.');
      if (!session.files[path] && flags.has('f')) continue;
      const node = requireNode(session, path);
      if (node.type === 'dir' && !flags.has('r')) fail(`Это каталог: ${path}. Для удаления требуется -r.`);
      if (below(session.cwd, path)) fail('Нельзя удалить текущий каталог или его родителя. Сначала перейди в другой каталог.');
      requireParentWrite(session, path);
      const removing = Object.keys(session.files).filter(key => below(key, path));
      for (const key of removing) {
        requireParentWrite(session, key);
        if (session.files[key].type === 'dir' && removing.some(child => parent(child) === key) && !permitted(session.files[key], 5)) fail(`Нет права чтения и прохода в удаляемый каталог: ${key}.`);
      }
      for (const key of removing) delete session.files[key];
    }
    return result('');
  }
  if (command === 'grep' || command === 'rg') {
    const { values, flags } = options(args, 'incvF');
    requireCount(values, 1, 100, command);
    const [pattern, ...requested] = values, match = buildMatcher(pattern, flags);
    const sources = [];
    let inputSize = 0;
    const addSource = (name, content) => {
      inputSize += content.length;
      if (inputSize > MAX_CONTENT || sources.length >= MAX_FILES) fail('Слишком много входных данных для одного поиска. Уточни путь или выбери меньше файлов.');
      sources.push({ name, content });
    };
    if (command === 'rg' && !requested.length && !piped) requested.push('.');
    if (!requested.length) addSource('', stdin);
    for (const value of requested) {
      if (value === '-') { addSource('-', stdin); continue; }
      const path = resolvePath(value, session.cwd), node = requireNode(session, path);
      if (node.type === 'dir') {
        if (command !== 'rg') fail('Для рекурсивного поиска в каталоге используй rg.');
        if (!permitted(node, 5)) fail(`Нет права чтения каталога: ${path}.`);
        for (const key of Object.keys(session.files).sort()) {
          const suffix = key.slice(path.length + 1);
          if (key === path || !below(key, path) || suffix.split('/').some(part => part.startsWith('.'))) continue;
          if (session.files[key].type === 'dir') {
            requireNode(session, key, 'dir');
            if (!permitted(session.files[key], 5)) fail(`Нет права чтения каталога: ${key}.`);
          } else addSource(key, readFile(session, key));
        }
      } else addSource(value, readFile(session, path));
    }
    const output = [], multiple = sources.length > 1;
    let hits = 0, outputSize = 0;
    const addOutput = text => {
      outputSize += text.length + 1;
      if (outputSize > MAX_CONTENT) fail('Вывод поиска превышает 100 000 символов. Используй -c или уточни поиск.');
      output.push(text);
    };
    for (const source of sources) {
      const found = linesOf(source.content).map((text, index) => ({ text, index })).filter(item => flags.has('v') ? !match(item.text) : match(item.text));
      hits += found.length;
      const prefix = multiple ? source.name + ':' : '';
      if (flags.has('c')) addOutput(prefix + found.length);
      else for (const item of found) addOutput(prefix + (flags.has('n') ? `${item.index + 1}:` : '') + item.text);
    }
    return { output: linesOutput(output), exitCode: hits ? 0 : 1 };
  }
  if (command === 'find') {
    let base = '.', type = null, name = '*', maxDepth = Infinity, at = 0;
    if (args[0] && !args[0].startsWith('-')) { base = args[0]; at++; }
    for (; at < args.length; at++) {
      const flag = args[at], value = args[++at];
      if (flag === '-type' && ['f', 'd'].includes(value)) type = value;
      else if (flag === '-name' && typeof value === 'string') { name = value; nameMatches('', name); }
      else if (flag === '-maxdepth' && /^\d{1,3}$/.test(value || '')) maxDepth = Number(value);
      else fail(`Неподдерживаемый параметр find: ${flag}${value === undefined ? '' : ' ' + value}. Посмотри help find.`);
    }
    const path = resolvePath(base, session.cwd), root = requireNode(session, path);
    if (root.type === 'dir' && maxDepth > 0 && !permitted(root, 5)) fail(`Нет права чтения каталога: ${path}.`);
    const found = [];
    const prefix = base === '~' || base.startsWith('~/') ? path : base.replace(/\/$/, '');
    for (const key of Object.keys(session.files).sort()) {
      if (!below(key, path)) continue;
      const suffix = key.slice(path.length), depth = suffix ? suffix.split('/').length - 1 : 0;
      const node = session.files[key];
      if (depth > maxDepth) continue;
      requireNode(session, key);
      if (node.type === 'dir' && depth < maxDepth && !permitted(node, 5)) fail(`Нет права чтения каталога: ${key}.`);
      if (type && node.type !== (type === 'f' ? 'file' : 'dir')) continue;
      if (!nameMatches(basename(key), name)) continue;
      found.push(prefix + suffix);
    }
    return result(linesOutput(found));
  }
  if (command === 'wc') {
    const { values, flags } = options(args, 'lwcm');
    const inputs = values.length ? values.map(name => ({ name, content: name === '-' ? stdin : readFile(session, name) })) : [{ name: '', content: stdin }];
    const order = ['l', 'w', 'c', 'm'].filter(flag => flags.has(flag) || (!flags.size && flag !== 'm'));
    const stats = text => ({ l: (text.match(/\n/g) || []).length, w: (text.match(/\S+/gu) || []).length, c: new TextEncoder().encode(text).length, m: [...text].length });
    const format = (count, name) => order.map(flag => count[flag]).join(' ') + (name ? ' ' + name : '');
    const output = inputs.map(item => format(stats(item.content), item.name));
    if (inputs.length > 1) {
      const total = { l: 0, w: 0, c: 0, m: 0 };
      for (const item of inputs) { const count = stats(item.content); for (const key of Object.keys(total)) total[key] += count[key]; }
      output.push(format(total, 'total'));
    }
    return result(linesOutput(output));
  }
  if (command === 'sort') {
    const { values, flags } = options(args, 'rnu');
    let lines = linesOf(contents(session, values, stdin));
    const compare = flags.has('n') ? (a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0) : (a, b) => a < b ? -1 : a > b ? 1 : 0;
    lines.sort(compare);
    if (flags.has('r')) lines.reverse();
    if (flags.has('u')) lines = [...new Set(lines)];
    return result(linesOutput(lines));
  }
  if (command === 'uniq') {
    const { values, flags } = options(args, 'cdu');
    requireCount(values, 0, 1, command);
    const groups = [];
    for (const text of linesOf(contents(session, values, stdin))) {
      if (groups.at(-1)?.text === text) groups.at(-1).count++;
      else groups.push({ text, count: 1 });
    }
    return result(linesOutput(groups.filter(group => (!flags.has('d') || group.count > 1) && (!flags.has('u') || group.count === 1)).map(group => (flags.has('c') ? String(group.count).padStart(7, ' ') + ' ' : '') + group.text)));
  }
  if (command === 'chmod') {
    const { values } = options(args);
    requireCount(values, 2, 100, command);
    const [mode, ...paths] = values;
    if (!validMode(mode)) fail('Учебный chmod поддерживает три восьмеричные цифры, например 600, 644 или 755.');
    for (const value of paths) requireNode(session, resolvePath(value, session.cwd)).mode = mode;
    return result('');
  }
  fail(`Команда ещё не реализована: ${command}`);
}

/** Execute one bounded command line and return a new session. Errors are atomic. */
export function runCommand(raw, line) {
  const base = sanitizeTerminal(raw);
  const text = typeof line === 'string' ? line.trim() : '';
  if (!text) return { session: base, output: '', error: false, exitCode: 0 };
  base.history = [...base.history, text.slice(0, MAX_LINE)].slice(-MAX_HISTORY);
  const session = JSON.parse(JSON.stringify(base));
  try {
    if (text.length > MAX_LINE) fail('Команда слишком длинная: максимум 4096 символов.');
    if (/[\r\n\u0000]/.test(text)) fail('Вводи одну строку за раз. Для добавления строки в файл используй echo и >>.');
    const { commands, redirect } = parseLine(text);
    if (!commands.length) return { session: base, output: '', error: false, exitCode: 0 };
    let output = '', exitCode = 0, clear = false;
    if ((commands.length > 1 || redirect) && commands.some(words => words[0] === 'clear')) fail('clear используется отдельно от конвейеров и перенаправлений.');
    for (let i = 0; i < commands.length; i++) {
      const result = execute(session, commands[i], output, i > 0);
      output = result.output;
      exitCode = result.exitCode;
      clear = !!result.clear;
      if (output.length > MAX_CONTENT) fail('Вывод превышает 100 000 символов. Уточни команду или используй head.');
      assertBounds(session);
    }
    if (redirect) { writeFile(session, redirect.path, output, redirect.append); output = ''; assertBounds(session); }
    session.lastExit = exitCode;
    return { session, output: output.length > MAX_OUTPUT ? output.slice(0, MAX_OUTPUT) + '\n… Вывод сокращён. Используй head, tail или уточни поиск.\n' : output, error: false, exitCode, ...(clear ? { clear: true } : {}) };
  } catch (error) {
    base.lastExit = 2;
    return { session: base, output: error instanceof ShellError ? error.message + '\n' : 'Не удалось обработать команду. Проверь синтаксис через help.\n', error: true, exitCode: 2 };
  }
}

/** Goals intentionally inspect the resulting state, never the chosen commands. */
export function evaluateMission(raw, mission) {
  const session = sanitizeTerminal(raw);
  const goals = Array.isArray(mission?.goals) ? mission.goals.slice(0, 50) : [];
  const checks = goals.map(rawGoal => {
    const goal = plainObject(rawGoal) ? rawGoal : {};
    let passed = false;
    try {
      if (goal.type === 'cwd') passed = session.cwd === resolvePath(goal.expected);
      else {
        const path = resolvePath(goal.path), node = session.files[path];
        if (goal.type === 'exists') passed = !!node && (!goal.expected || node.type === goal.expected);
        else if (goal.type === 'notExists') passed = !node;
        else if (goal.type === 'content') passed = node?.type === 'file' && node.content === goal.expected;
        else if (goal.type === 'lines') passed = node?.type === 'file' && linesOf(node.content).length === goal.expected;
        else if (goal.type === 'mode') passed = !!node && node.mode === goal.expected;
      }
    } catch { /* Invalid goals cannot be awarded. */ }
    return { label: typeof goal.label === 'string' ? goal.label : 'Проверка результата', passed };
  });
  return { passed: checks.length > 0 && checks.every(check => check.passed), checks };
}
