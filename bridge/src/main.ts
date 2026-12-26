import { startBridge } from './server.js'

const server = await startBridge({port: Number(process.env.PORT ?? 8787)})
const address = server.address()
if (address && typeof address !== 'string') console.log(`PaperCraft bridge: http://127.0.0.1:${address.port}/api`)
process.once('SIGTERM', server.shutdown)
process.once('SIGINT', server.shutdown)
