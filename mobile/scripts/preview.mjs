import {createServer, request} from 'node:http'
import {fileURLToPath} from 'node:url'
import sirv from 'sirv'

const assets=sirv(fileURLToPath(new URL('../dist/web/', import.meta.url)), {dev:true, single:true})
const host='127.0.0.1', port=4338
const preview=createServer((req,res)=>{
  if(req.headers.host!==host+':'+port||!['GET','HEAD'].includes(req.method)){
    res.writeHead(403, {'Content-Type':'application/json; charset=utf-8'})
    return res.end(JSON.stringify({error:'로컬 미리보기에서는 읽기만 가능해요.'}))
  }
  if(req.url==='/phone'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'})
    return res.end('<!doctype html><title>k3rn</title><body style="margin:0;background:#e4e8f1;display:grid;place-items:center;height:100dvh"><iframe style="border:none;width:min(390px,100vw);height:min(844px,100dvh)" title="k3rn" src="/"></iframe></body>')
  }
  if(req.url.startsWith('/api/')){
    if(!['/api/mobile','/api/comments','/api/me'].includes(req.url.split('?')[0])){
      res.writeHead(404);return res.end()
    }
    // Do not forward any browser or user credentials in the read-only preview.
    const proxy=request({host,port:4321,path:req.url},upstream=>{
      res.writeHead(upstream.statusCode,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
      upstream.pipe(res)
    })
    proxy.on('error',()=>{res.writeHead(503);res.end()})
    return proxy.end()
  }
  assets(req,res)
})
preview.listen(port,host,()=>console.log('http://'+host+':'+port+'/'))
