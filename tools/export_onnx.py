# Real-ESRGAN realesr-general-x4v3 (SRVGGNetCompact) -> ONNX
import torch, torch.nn as nn, numpy as np, onnxruntime as ort
class SRVGGNetCompact(nn.Module):
    def __init__(s, num_in_ch=3, num_out_ch=3, num_feat=64, num_conv=32, upscale=4):
        super().__init__(); s.upscale=upscale
        s.body=nn.ModuleList([nn.Conv2d(num_in_ch,num_feat,3,1,1), nn.PReLU(num_parameters=num_feat)])
        for _ in range(num_conv):
            s.body.append(nn.Conv2d(num_feat,num_feat,3,1,1)); s.body.append(nn.PReLU(num_parameters=num_feat))
        s.body.append(nn.Conv2d(num_feat,num_out_ch*upscale*upscale,3,1,1))
        s.up=nn.PixelShuffle(upscale)
    def forward(s,x):
        o=x
        for l in s.body: o=l(o)
        o=s.up(o)
        return o+nn.functional.interpolate(x,scale_factor=s.upscale,mode='nearest')
m=SRVGGNetCompact(); sd=torch.load('realesr-general-x4v3.pth',map_location='cpu')
m.load_state_dict(sd.get('params_ema',sd.get('params',sd))); m.eval()
x=torch.rand(1,3,64,64)
torch.onnx.export(m,x,'../models/realesr-general-x4v3.onnx',input_names=['input'],output_names=['output'],
  dynamic_axes={'input':{2:'h',3:'w'},'output':{2:'H',3:'W'}},opset_version=17,dynamo=False)
s=ort.InferenceSession('../models/realesr-general-x4v3.onnx')
y=s.run(None,{'input':x.numpy()})[0]
print(y.shape, np.abs(y-m(x).detach().numpy()).max())
y2=s.run(None,{'input':np.random.rand(1,3,50,70).astype('float32')})[0]; print(y2.shape)
