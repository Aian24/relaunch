import net from "net";

export interface RedisHealthStatus {
  configured: boolean;
  reachable: boolean;
  host: string;
  port: number;
  latencyMs?: number;
  error?: string;
}

function parseRedisConfig(): { configured: boolean; host: string; port: number; password?: string } {
  const raw = process.env.REDIS_URL?.trim();
  if (!raw) {
    return { configured: false, host: "127.0.0.1", port: 6379 };
  }
  try {
    const parsed = new URL(raw);
    return {
      configured: true,
      host: parsed.hostname || "127.0.0.1",
      port: Number(parsed.port || 6379),
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    };
  } catch {
    return { configured: true, host: "127.0.0.1", port: 6379 };
  }
}

function encodeRespCommand(args: string[]): string {
  const chunks = [`*${args.length}\r\n`];
  for (const arg of args) {
    const buf = Buffer.from(arg, "utf8");
    chunks.push(`$${buf.length}\r\n${arg}\r\n`);
  }
  return chunks.join("");
}

function sendRedisCommand(args: string[], timeoutMs = 1200): Promise<string> {
  const cfg = parseRedisConfig();
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: cfg.host, port: cfg.port });
    let buffer = "";
    let settled = false;

    const cleanup = () => {
      socket.removeAllListeners();
      socket.destroy();
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    socket.setTimeout(timeoutMs);
    socket.on("timeout", () => fail(new Error("Redis connection timed out")));
    socket.on("error", (err) => fail(err));

    socket.on("connect", () => {
      const payload = cfg.password
        ? encodeRespCommand(["AUTH", cfg.password]) + encodeRespCommand(args)
        : encodeRespCommand(args);
      socket.write(payload);
    });

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n").filter(Boolean);
      const expectedLines = cfg.password ? 2 : 1;
      if (lines.length >= expectedLines) {
        settled = true;
        cleanup();
        const last = lines[lines.length - 1];
        if (last.startsWith("-")) {
          reject(new Error(last.slice(1)));
        } else {
          resolve(last);
        }
      }
    });
  });
}

export async function pingStudioRedis(): Promise<RedisHealthStatus> {
  const cfg = parseRedisConfig();
  const start = Date.now();
  try {
    const reply = await sendRedisCommand(["PING"], 1200);
    return {
      configured: cfg.configured,
      reachable: reply.includes("PONG"),
      host: cfg.host,
      port: cfg.port,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      configured: cfg.configured,
      reachable: false,
      host: cfg.host,
      port: cfg.port,
      latencyMs: Date.now() - start,
      error: err?.message || "Redis unreachable",
    };
  }
}

export async function pushRedisQueueEvent(queueName: string, payload: Record<string, any>): Promise<boolean> {
  try {
    await sendRedisCommand(["RPUSH", queueName, JSON.stringify(payload)], 800);
    await sendRedisCommand(["LTRIM", queueName, "-200", "-1"], 800).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

