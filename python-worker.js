/* Pinned official Pyodide distribution; loaded only when the learner runs code. */
const BASE='https://cdn.jsdelivr.net/pyodide/v0.29.2/full/';
let runtime;
const bootstrap=String.raw`
import io as _kl_io, json as _kl_json, contextlib as _kl_contextlib
import traceback as _kl_traceback, os as _kl_os, tempfile as _kl_tempfile, sys as _kl_sys
class _KLLimitedOutput(_kl_io.StringIO):
    def write(self, text):
        if self.tell() + len(text) > 16000:
            raise RuntimeError('Слишком много вывода: лимит 16000 символов. Сократи print() в цикле.')
        return super().write(text)
def _kodlis_execute(source, checks, stdin):
    output = _KLLimitedOutput()
    errors = _KLLimitedOutput()
    scope = {'__name__': '__main__'}
    result = {'ok': False, 'passed': False, 'output': '', 'error': '', 'testError': ''}
    old_input = _kl_sys.stdin
    old_cwd = _kl_os.getcwd()
    with _kl_tempfile.TemporaryDirectory(prefix='kodlis-') as folder:
        try:
            _kl_os.chdir(folder)
            _kl_sys.stdin = _kl_io.StringIO(stdin)
            with _kl_contextlib.redirect_stdout(output), _kl_contextlib.redirect_stderr(errors):
                exec(compile(source, 'main.py', 'exec'), scope)
            result['ok'] = True
            result['output'] = output.getvalue()
            scope['_output'] = result['output']
            if checks.strip():
                try:
                    with _kl_contextlib.redirect_stdout(_KLLimitedOutput()), _kl_contextlib.redirect_stderr(_KLLimitedOutput()):
                        exec(compile(checks, 'проверка задания', 'exec'), scope)
                    result['passed'] = True
                except BaseException as error:
                    result['testError'] = str(error) or 'Результат не совпал с условием. Проверь имена, значения и граничные случаи.'
            else:
                result['passed'] = True
        except BaseException:
            result['output'] = output.getvalue()
            result['error'] = _kl_traceback.format_exc(limit=5)[-2600:]
        finally:
            _kl_sys.stdin = old_input
            _kl_os.chdir(old_cwd)
    if errors.getvalue():
        result['output'] += '\n' + errors.getvalue()
    return _kl_json.dumps(result, ensure_ascii=False)
`;
async function load(){if(!runtime){importScripts(BASE+'pyodide.js');runtime=loadPyodide({indexURL:BASE}).then(py=>{py.runPython(bootstrap);return py;});}return runtime;}
self.onmessage=async({data})=>{
  const {id,code,tests,stdin}=data;
  try{
    const py=await load();
    self.postMessage({id,type:'status',stage:'running',text:'Python готов. Выполняем программу…'});
    const execute=py.globals.get('_kodlis_execute');
    try {const raw=execute(code,tests,stdin);self.postMessage({id,type:'result',result:JSON.parse(raw)});} finally {execute.destroy();}
  }catch(error){runtime=null;self.postMessage({id,type:'error',error:'Не удалось загрузить среду Python. Нужен доступ к cdn.jsdelivr.net. Проверь интернет и повтори запуск. '+String(error.message||error).slice(0,180)});}
};
