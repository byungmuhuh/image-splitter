// onnxruntime-web 런타임과 모델을 www/ 로 복사
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),www=path.join(root,'www'),lib=path.join(www,'lib');
fs.mkdirSync(lib,{recursive:true});
const ort=path.join(root,'node_modules/onnxruntime-web/dist');
for(const f of fs.readdirSync(ort)){
  if(/^ort\.min\.js$|^ort-wasm-simd-threaded(\.jsep)?\.(wasm|mjs)$|^ort-wasm-simd-threaded\.(wasm|mjs)$/.test(f))
    fs.copyFileSync(path.join(ort,f),path.join(lib,f));
}
fs.mkdirSync(path.join(www,'models'),{recursive:true});
fs.copyFileSync(path.join(root,'models/realesr-general-x4v3.onnx'),path.join(www,'models/realesr-general-x4v3.onnx'));
console.log('www ready:',fs.readdirSync(lib).join(', '));
