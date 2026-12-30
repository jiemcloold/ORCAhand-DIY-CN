import dictionary from './zh-CN.json'
import templates from './patterns.json'
const words: Record<string,string> = dictionary
const norm=(s:string)=>s.replace(/\\n/g,' ').replace(/\s+/g,' ').trim()
const fragments=Object.entries(words).filter(([source])=>source.length>=22&&/[a-zA-Z]{3,}/.test(source)&&!/[\u3400-\u9fff]/.test(source)).sort((a,b)=>b[0].length-a[0].length)
const fingers: Record<string,string>={thumb:'拇指',index:'食指',middle:'中指',ring:'无名指',pinky:'小指',wrist:'手腕'}
const joints:Record<string,string>={abd:'左右侧摆',mcp:'指根弯曲',pip:'指间弯曲',dip:'末节弯曲',cmc:'掌根转动',fingertip:'指尖'}
// OS exceptions arrive at runtime, sometimes after another label was translated.
// Interpret the message, not just errno: error numbers differ between systems.
const serialErrors:Record<string,string>={
 'Device not configured':'系统当前无法访问该串口设备',
 'No such device':'系统找不到该设备',
 'No such file or directory':'系统找不到指定的设备或文件路径',
 'Input/output error':'设备读写失败',
 'Resource busy':'设备正被占用',
 'Device or resource busy':'设备或资源正被占用',
 'Permission denied':'没有访问该设备的权限',
 'Operation not permitted':'系统不允许此操作',
 'Bad file descriptor':'设备连接句柄已失效',
 'Operation timed out':'设备通信超时',
}
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const errnoInText=new RegExp('\\[Errno (\\d+)\\]\\s*('+Object.keys(serialErrors).sort((a,b)=>b.length-a.length).map(escape).join('|')+')(?![a-zA-Z])','g')
function embeddedSystemErrors(text:string):string {
 return text.replace(/\(\s*(\d+),\s*(['"])([^'"]+)\2\s*\)/g,(original,code,_quote,message)=>
  serialErrors[message]?`${serialErrors[message]}（错误码 ${code}）`:original)
  .replace(errnoInText,(_original,code,message)=>`${serialErrors[message]}（错误码 ${code}）`)
}
const patterns=templates.map(([source,target])=>{
 const ids:number[]=[]; let cursor=0,pattern=''
 for(const m of source.matchAll(/\{(\d+)\}/g)){pattern+=escape(source.slice(cursor,m.index))+'(.*?)';ids.push(Number(m[1]));cursor=m.index!+m[0].length}
 pattern+=escape(source.slice(cursor))
 return {regex:new RegExp('^'+pattern+'$'),ids,target}
})
export function translateText(text:string,depth=0):string {
 // Translate exceptions wherever they occur, including Chinese safety messages.
 // The safety warning, device paths and errno are never discarded.
 text=embeddedSystemErrors(text)
 if (/no motor (responded|answered)/i.test(text))return '舵机没有回应：请先检查是否接通 12V 电源（只插 USB 不够）。若电源已接通，再检查舵机总线连接。仅凭没有回应，无法确定一定是未插电源。'
 const clean=norm(text),exact=words[clean]??words[clean.toLowerCase()]
 if(exact!==undefined)return exact
 if(fingers[clean])return fingers[clean]
 if(depth<4){
  const chinesePrefix=clean.match(/^([^：\n]*[\u3400-\u9fff][^：\n]*：)(.+)$/)
  if(chinesePrefix)return chinesePrefix[1]+translateText(chinesePrefix[2],depth+1)
  const serialPrefix=clean.match(/^(read failed|write failed|Could not configure port|connect failed unexpectedly|connect error|session init):\s*(.+)$/i)
  if(serialPrefix){
   const labels:Record<string,string>={'read failed':'串口读取失败','write failed':'串口写入失败','could not configure port':'无法设置串口参数','connect failed unexpectedly':'连接时发生异常','connect error':'连接出错','session init':'设备会话初始化'}
   return labels[serialPrefix[1].toLowerCase()]+'：'+translateText(serialPrefix[2],depth+1)
  }
  const portError=clean.match(/^(could not open port|Could not exclusively lock port) (.+?):\s*(.+)$/i)
  if(portError)return (portError[1].toLowerCase()==='could not open port'?'无法打开串口 ':'无法独占串口 ')+portError[2]+'：'+translateText(portError[3],depth+1)
  const bus=clean.match(/^(?:motor|motors|舵机) bus unresponsive:\s*(.+)$/i)
  if(bus)return '舵机通信中断：'+translateText(bus[1],depth+1)
  const osError=clean.match(/^\(\s*(\d+),\s*['"](.+?)['"]\s*\)$/)
    ??clean.match(/^\[Errno (\d+)\]\s*(.+)$/)
  if(osError&&serialErrors[osError[2]])return `${serialErrors[osError[2]]}（错误码 ${osError[1]}）`
  if(serialErrors[clean])return serialErrors[clean]
  if(text.includes('\n'))return text.split('\n').map(line=>translateText(line,depth+1)).join('\n')
  const prefixed=clean.match(/^(Error|RuntimeError|ValueError|TypeError|WARNING|WARN|INFO|ERROR|warning|info|error|command failed|teleop failed|state →):?\s+(.+)$/)
  if(prefixed)return ({Error:'错误',RuntimeError:'运行错误',ValueError:'参数错误',TypeError:'类型错误',WARNING:'警告',WARN:'警告',INFO:'提示',ERROR:'错误',warning:'警告',info:'提示',error:'错误','command failed':'运动指令失败','teleop failed':'遥操作失败','state →':'设备状态'} as Record<string,string>)[prefixed[1]]+'：'+translateText(prefixed[2],depth+1)
  const connection=clean.match(/^\[motors\] Connection successful \((.+) @ (.+), (\d+) baud\)$/)
  if(connection)return `舵机连接成功（${connection[1]==='feetech'?'飞特':connection[1]}，串口 ${connection[2]}，${connection[3]} 波特）`
  const heat=clean.match(/^([\d.]+) °C max \((.+)\)(.*)$/)
  if(heat)return `最高 ${heat[1]} °C（${translateText(heat[2],depth+1)}）${translateText(heat[3],depth+1)}`
  const state=clean.match(/^connected \((.+)\)$/)
  if(state)return '已连接（'+translateText(state[1],depth+1)+'）'
  const code=clean.match(/^File "(.+)", line (\d+), in (.+)$/)
  if(code)return `文件：${code[1]}，第 ${code[2]} 行，函数：${code[3]}`
  if(clean==='Traceback (most recent call last):')return '错误调用过程（最后调用在末尾）：'
  if(clean.includes('All log messages before absl::InitializeLog()'))return '日志系统初始化前，所有日志会输出到标准错误流。'
  if(clean.includes('Created TensorFlow Lite XNNPACK delegate for CPU.'))return '已创建 TensorFlow Lite 的 XNNPACK 处理器，使用 CPU 推理。'
  if(clean.includes('Feedback manager requires a model with a single signature inference. Disabling support for feedback tensors.'))return '模型不符合反馈管理器对单一推理签名的要求，已关闭反馈张量支持。'
  if(clean.includes('OpenCV: not authorized to capture video'))return 'OpenCV 尚未获得摄像头权限，正在请求授权。'
  if(clean.includes('OpenCV: camera failed to properly initialize!'))return 'OpenCV 摄像头初始化失败。'
  if(clean.includes('Failed list devices for backend avfoundation'))return '无法通过 macOS 的摄像头接口列出设备。'
  const gl=clean.match(/GL version: (.+), renderer: (.+)$/)
  if(gl)return `图形接口版本：${gl[1]}；图形处理器：${gl[2]}`
 }
 const joint=clean.match(/^(thumb|index|middle|ring|pinky)[_ ](abd|mcp|pip|dip|cmc|fingertip)$/i)
 if(joint)return fingers[joint[1].toLowerCase()]+' · '+joints[joint[2].toLowerCase()]
 if(depth<4&&/[a-zA-Z]/.test(clean))for(const {regex,ids,target} of patterns){
  const match=clean.match(regex);if(!match)continue
  return target.replace(/\{(\d+)\}/g,(_,i)=>translateText(match[ids.indexOf(Number(i))+1]??'',depth+1))
 }
 if(clean.startsWith('启动 '))return '启动 '+translateText(clean.slice(3),depth+1)
 if(depth<4&&/[a-zA-Z]{3,}\s+[a-zA-Z]/.test(clean)){
  let translated=clean
  for(const [source,target] of fragments)if(translated.includes(source))translated=translated.split(source).join(target)
  if(translated!==clean)return translateText(translated,depth+1)
 }
 if(!/[\/\\]|\.(py|yaml|json|toml|stl|glb)\b/.test(text))return text.replace(/\b(thumb|index|middle|ring|pinky)_(abd|mcp|pip|dip|cmc|fingertip)\b/g,(_,f,j)=>fingers[f]+'·'+joints[j])
 return text
}
const cache=new Map<string,string>()
/** Only apply at render boundaries; never change command IDs or numeric values. */
export function localize<T>(value:T):T {
 if(typeof value==='string'){
  const saved=cache.get(value);if(saved!==undefined)return saved as T
  const translated=translateText(value);if(cache.size>4096)cache.clear();cache.set(value,translated)
  return translated as T
 }
 if(Array.isArray(value))return value.map(v=>localize(v)) as T
 return value
}
