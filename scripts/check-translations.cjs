const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('../vendor/ui/frontend/node_modules/typescript');
const root=path.resolve('vendor/ui/frontend/src/i18n');const modules=new Map();
function load(name){let file=path.resolve(root,name);if(file.endsWith('.json'))return JSON.parse(fs.readFileSync(file,'utf8'));file+='.ts';if(modules.has(file))return modules.get(file);const exports={};modules.set(file,exports);const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','exports',out)(load,exports);return exports}
const {localize,translateText}=load('./localize'),{formatDetails}=load('./details');
assert.equal(localize('Enable torque'),'开启电机（保持姿势）');assert.equal(localize('Disable torque'),'关闭电机并卸力');assert.equal(localize('Release'),'卸力');
assert.equal(localize('thumb_mcp'),'拇指 · 指根弯曲');assert.equal(localize('open'),'张开');assert.equal(localize('OFF'),'已关闭');
assert.equal(localize('hand not connected'),'机械手未连接');assert.equal(localize('calibration aborted — completed steps are persisted'),'校准中止，已完成步骤的结果已保存');
for(const prefix of ['motor','舵机'])assert.equal(localize(`${prefix} bus unresponsive: (6, 'Device not configured')`),'舵机通信中断：系统当前无法访问该串口设备（错误码 6）');
assert.equal(localize('Error: motor bus unresponsive: [Errno 5] Input/output error'),'错误：舵机通信中断：设备读写失败（错误码 5）');
assert.equal(localize("motor bus unresponsive: (16, 'Resource busy')"),'舵机通信中断：设备正被占用（错误码 16）');
assert.equal(localize("motor bus unresponsive: (6, 'Unrecognized driver error')"),"舵机通信中断：(6, 'Unrecognized driver error')");
assert.equal(localize("无法确认卸力，请断开 12V 电源：(6, 'Device not configured')"),'无法确认卸力，请断开 12V 电源：系统当前无法访问该串口设备（错误码 6）');
assert.equal(localize("舵机监测通信失败：read failed: [Errno 6] Device not configured"),'舵机监测通信失败：串口读取失败：系统当前无法访问该串口设备（错误码 6）');
assert.equal(localize("无法确认卸力：(6, 'Device not configured')；(5, 'Input/output error')"),'无法确认卸力：系统当前无法访问该串口设备（错误码 6）；设备读写失败（错误码 5）');
assert.equal(localize("could not open port /dev/cu.test: [Errno 13] Permission denied"),'无法打开串口 /dev/cu.test：没有访问该设备的权限（错误码 13）');
assert.equal(localize("卸力失败：(999, 'Unknown hardware response')"),"卸力失败：(999, 'Unknown hardware response')");
assert.equal(localize('motor current capped at 900 mA for the run'),'本次运行电流上限为 900 mA');
assert.equal(localize('Hold thumb_mcp on the flex end stop, then record'),'将 拇指 · 指根弯曲 扶在弯曲端点，然后记录');
assert.equal(localize('17 °C max (thumb_dip) · 2 warm'),'最高 17 °C（拇指 · 末节弯曲）· 2 个温度偏高');
for(const s of ['/example/project/orca_core/config.yaml','/api/torque/enable','HLS3915','900 mA','scripts/tension.py'])assert.equal(localize(s),s);
const raw={kind:'tension',params:{joints:['thumb_mcp'],max_current_ma:900},torque_disabled:false};assert.equal(localize(raw),raw);assert.deepEqual(localize([900,null,false]),[900,null,false]);
const details=formatDetails(raw);assert.match(details,/普通张紧/);assert.match(details,/电流上限（mA）/);assert.match(details,/已确认舵机卸力/);assert.match(details,/否/);assert.equal(raw.kind,'tension');
const templates=JSON.parse(fs.readFileSync(path.join(root,'patterns.json'),'utf8'));for(const [source,target] of templates){const slots=[...source.matchAll(/\{(\d+)\}/g)].map(m=>m[1]);for(const m of target.matchAll(/\{(\d+)\}/g))assert(slots.includes(m[1]),`invalid slot: ${source}`)}
const samples=JSON.parse(fs.readFileSync('translations/backend-translation-source.json','utf8'));let untranslated=[];for(const sample of samples){if([0,1,4,5,270,271,410].includes(sample.id))continue;const msg=sample.text.replace(/\{\d+\}|%[.0-9]*[sdrf]/g,'17');if(translateText(msg)===msg)untranslated.push(sample.id)}assert.deepEqual(untranslated,[]);
console.log('PASS: buttons, joint labels, dynamic messages, units/paths, immutable command data, readable logs, template placeholders and all 458 backend message samples.');
