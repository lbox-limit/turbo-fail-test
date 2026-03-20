import Fastify from 'fastify';

const host = process.env.BIND_HOST;
const port = Number(process.env.PORT ?? 41230);
const startupDelayMs = Number(process.env.STARTUP_DELAY_MS ?? 0);
const randomStartupDelayMaxMs = Number(process.env.RANDOM_STARTUP_DELAY_MAX_MS ?? 0);
const randomStartupDelayMs =
  randomStartupDelayMaxMs > 0
    ? Math.floor(Math.random() * (randomStartupDelayMaxMs + 1))
    : 0;
const effectiveStartupDelayMs = startupDelayMs + randomStartupDelayMs;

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
  app.log.info(
    {
      host: host ?? null,
      port,
      startupDelayMs,
      randomStartupDelayMaxMs,
      randomStartupDelayMs,
      effectiveStartupDelayMs
    },
    'fastify bootstrap complete'
  );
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

if (effectiveStartupDelayMs > 0) {
  await sleep(effectiveStartupDelayMs);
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
