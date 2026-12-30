import json
from urllib.parse import parse_qs
class BrowserGuard:
    def __init__(self,app,token,state,port):self.app,self.token,self.state,self.port=app,token,state,port
    async def __call__(self,scope,receive,send):
        if scope['type']=='websocket' and scope['path']=='/ws':
            headers=dict(scope['headers']);origin=headers.get(b'origin',b'').decode()
            q=parse_qs(scope.get('query_string',b'').decode())
            if origin not in (f'http://127.0.0.1:{self.port}',f'http://localhost:{self.port}') or q.get('token',[''])[0]!=self.token:
                await send({'type':'websocket.close','code':4403});return
            async def safe_receive():
                event=await receive()
                if event['type']=='websocket.receive':
                    try:
                        data=json.loads(event.get('text','{}'))
                        if data.get('type')=='cmd.joints.target':
                            # Motion always uses REST, where freshness/ownership are checked.
                            event={**event,'text':json.dumps({'type':'rejected.use_rest'})}
                    except ValueError:pass
                return event
            await self.app(scope,safe_receive,send)
        else:await self.app(scope,receive,send)
