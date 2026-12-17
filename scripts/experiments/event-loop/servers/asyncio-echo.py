import asyncio
async def handle(r, w):
    while data := await r.read(65536):
        w.write(data); await w.drain()
    w.close()
async def main():
    srv = await asyncio.start_server(handle, '127.0.0.1', 9901)
    async with srv: await srv.serve_forever()
asyncio.run(main())
