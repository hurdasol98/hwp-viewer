// Development checks for the classic scripts embedded in the standalone viewer.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const modules = Array.from(html.matchAll(/<script\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g),
  ([, name, source]) => ({name, source}));
const authored = modules.filter(module => module.name !== 'hxBundle');
const shell = ['index.html', 'manifest.webmanifest', 'sw.js'];

function lint() {
  const {Linter} = require('eslint');
  const linter = new Linter();
  const rules = Object.fromEntries(['no-unreachable', 'no-dupe-keys', 'no-dupe-args', 'use-isnan',
    'valid-typeof', 'no-unsafe-finally', 'no-async-promise-executor', 'no-compare-neg-zero'].map(rule => [rule, 'error']));
  const files = ['sw.js', 'scripts/standalone.cjs', ...fs.readdirSync(path.join(root,'tests'))
    .filter(file => file.endsWith('.cjs')).map(file => 'tests/'+file)];
  for (const {name, source} of [...authored, ...files.map(name => ({name, source:fs.readFileSync(path.join(root,name),'utf8')}))]) {
    for (const issue of linter.verify(source,{languageOptions:{ecmaVersion:2023,sourceType:'script'},rules})) {
      console.error(name + ':' + issue.line + ' ' + issue.message);
      process.exitCode = 1;
    }
  }
}

function typecheck() {
  const ts = require('typescript');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hwp-types-'));
  try {
    const files = authored.map(({name,source}) => {
      const file = path.join(temp, name+'.js');
      fs.writeFileSync(file, source);
      return file;
    });
    // Type the id lookup from the actual controls so renamed ids fail the check.
    const markup = html.slice(0, html.indexOf('<script'));
    const fields = Array.from(markup.matchAll(/<([a-z][\w-]*)\b[^>]*?\sid="([^"]+)"[^>]*>/gi),
      ([,tag,id]) => JSON.stringify(id)+': HTMLElementTagNameMap['+JSON.stringify(tag.toLowerCase())+']');
    const ids = path.join(temp,'elements.d.ts');
    fs.writeFileSync(ids,'interface ViewerElements {\n'+fields.join('\n')+'\n}');
    const program = ts.createProgram([...files, ids, path.join(__dirname,'browser.d.ts')],{
      allowJs:true, checkJs:true, noEmit:true, target:ts.ScriptTarget.ES2022, types:[],
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) {
      console.error(ts.formatDiagnostics(diagnostics,{getCanonicalFileName:name=>name,
        getCurrentDirectory:()=>temp, getNewLine:()=>'\n'}));
      process.exitCode = 1;
    }
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}

function build() {
  for (const {name,source} of modules) new vm.Script(source,{filename:name});
  const out = path.join(root,'dist');
  fs.mkdirSync(out,{recursive:true});
  for (const file of shell) fs.copyFileSync(path.join(root,file),path.join(out,file));
}

const checks = {lint,typecheck,build};
const action = process.argv[2];
if (!Object.hasOwn(checks, action)) throw Error('Choose lint, typecheck or build');
checks[action]();
if (!process.exitCode) console.log('PASS '+action);
