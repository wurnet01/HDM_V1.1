import pg from "pg";

const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;

pg.types.setTypeParser(OID_INT8, Number);
pg.types.setTypeParser(OID_DATE, identity);
pg.types.setTypeParser(OID_INTERVAL, identity);

const globalRef = globalThis as typeof globalThis & { __hdmPgPool__?: pg.Pool };

/**
 * One pool per process, shared by app queries and Better Auth.
 *
 * Without the `error` listener, Neon closing an idle connection emits an
 * unhandled 'error' event on the pool, which terminates the Node process —
 * every in-flight request on that instance then fails. The size and timeouts
 * keep a traffic burst from opening unbounded connections or hanging forever.
 */
export function getPgPool(connectionString: string): pg.Pool {
  if (globalRef.__hdmPgPool__) return globalRef.__hdmPgPool__;
  const pool = new pg.Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX) || 8,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    query_timeout: 20_000,
    allowExitOnIdle: true,
  });
  pool.on("error", (err) => {
    console.error("[db] idle client error (connection dropped, will reconnect):", err.message);
  });
  globalRef.__hdmPgPool__ = pool;
  return pool;
}
