import Fastify from 'fastify';

const host = process.env.BIND_HOST;
const port = Number(process.env.PORT ?? 41230);
const startupDelayMs = Number(process.env.STARTUP_DELAY_MS ?? 0);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const app = Fastify({ logger: true });

app.register(async function routes(instance) {
  instance.get('/', async (_request, reply) => {
    return reply.send({
      ok: true,
      pid: process.pid,
      host: host ?? 'localhost(default)',
      port
    });
  });
});

app.addHook('onReady', async () => {
  app.log.info({ host: host ?? null, port, startupDelayMs }, 'fastify bootstrap complete');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    app
      .close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}

process.on('uncaughtException', (error) => {
  app.log.error(error);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  app.log.error(reason);
  process.exit(1);
});

if (startupDelayMs > 0) {
  await sleep(startupDelayMs);
}

const listenOptions = host ? { host, port } : { port };
const address = await app.listen(listenOptions);

app.log.info(
  {
    listenOptions,
    address,
    addresses: app.addresses()
  },
  'fastify listening'
);
