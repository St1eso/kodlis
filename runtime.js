export class PythonRunner {
  constructor(){this.worker=null;this.pending=null;this.counter=0;this.ready=false;}
  run(code,{tests='',stdin='',onStatus=()=>{}}={}) {
    if(this.pending) return Promise.reject(new Error('Дождись завершения текущего запуска.'));
    if(!this.worker){this.worker=new Worker(new URL('./python-worker.js',import.meta.url));this.worker.onmessage=({data})=>this.receive(data);this.worker.onerror=()=>this.fail('Не удалось запустить Python. Проверь подключение к интернету и попробуй снова.');}
    return new Promise((resolve,reject)=>{
      const id=++this.counter;this.pending={id,resolve,reject,onStatus,timer:setTimeout(()=>this.fail('Python загружается слишком долго. Проверь интернет и попробуй ещё раз.'),90000)};
      onStatus(this.ready?'Выполняем программу…':'Загружаем Python. Первый запуск может занять до минуты…');this.worker.postMessage({id,code,tests,stdin});
    });
  }
  receive(data){const p=this.pending;if(!p||data.id!==p.id)return;if(data.type==='status'){if(data.stage==='running'){this.ready=true;clearTimeout(p.timer);p.timer=setTimeout(()=>this.fail('Программа остановлена через 8 секунд. Проверь условие цикла или уменьши объём вычислений.'),8000);}p.onStatus(data.text);return;}clearTimeout(p.timer);this.pending=null;if(data.type==='error'){this.worker?.terminate();this.worker=null;this.ready=false;p.reject(new Error(data.error));}else p.resolve(data.result);}
  fail(message){if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(new Error(message));this.pending=null;}this.worker?.terminate();this.worker=null;this.ready=false;}
  stop(){this.fail('Выполнение остановлено. Код сохранён — можно поправить его и запустить снова.');}
}
export function friendlyError(error){
  if(/SyntaxError/.test(error))return 'Python не понял запись. Проверь кавычки, скобки и двоеточие в конце условия или цикла.';
  if(/IndentationError|TabError/.test(error))return 'Проверь отступы: строки внутри условия, цикла и функции обычно начинаются с четырёх пробелов.';
  if(/NameError/.test(error))return 'Имя ещё не определено. Проверь опечатку и создай переменную до её использования.';
  if(/TypeError/.test(error))return 'Типы данных не совпали с операцией. Например, перед сложением текста с числом число нужно преобразовать.';
  if(/ValueError/.test(error))return 'Значение не подходит для операции. Проверь содержимое строки и ожидаемый формат.';
  if(/ZeroDivisionError/.test(error))return 'Делить на ноль нельзя. Проверь делитель до вычисления.';
  if(/IndexError/.test(error))return 'Такого индекса в последовательности нет. Помни: первый элемент имеет индекс 0.';
  if(/KeyError/.test(error))return 'В словаре нет такого ключа. Проверь его или используй .get().';
  if(/EOFError/.test(error))return 'Для input() не хватило строк. Добавь значения в поле «Ввод для программы»: по одному на строку.';
  if(/ModuleNotFoundError|ImportError/.test(error))return 'Этот модуль недоступен в текущей браузерной среде. Задания курса используют только поддерживаемые модули.';
  return 'Прочитай сообщение ниже: в нём Python подсказывает, что произошло.';
}
