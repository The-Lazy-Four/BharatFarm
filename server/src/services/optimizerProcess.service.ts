import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';

let optimizerProc: ChildProcess | null = null;
let isShuttingDown = false;

function resolvePythonExecutable(optimizerDir: string): string {
  const candidates = [
    path.join(optimizerDir, '.venv', 'Scripts', 'python.exe'),
    path.join(optimizerDir, '.venv', 'bin', 'python'),
    path.join(optimizerDir, '.venv', 'bin', 'python3'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

export function startOptimizerProcess(): void {
  if (process.env.NODE_ENV === 'test' || process.env.SKIP_OPTIMIZER_SPAWN === 'true') {
    return;
  }
  const configuredOptimizerUrl = process.env.OPTIMIZER_URL?.trim();
  if (configuredOptimizerUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\\d+)?\/?$/i.test(configuredOptimizerUrl)) {
    logger.info(`[OptimizerProcess] Using remote optimizer at ${configuredOptimizerUrl}; local Python spawn skipped.`);
    return;
  }
  if (optimizerProc) {
    return;
  }

  const optimizerDir = path.resolve(process.cwd(), 'optimizer');
  const fallbackDir = path.resolve(process.cwd(), '../optimizer');
  const cwd = fs.existsSync(optimizerDir) ? optimizerDir : fallbackDir;

  if (!fs.existsSync(cwd)) {
    logger.warn(`[OptimizerProcess] Optimizer directory not found at ${cwd}; skipping Python spawn.`);
    return;
  }

  const pythonBin = resolvePythonExecutable(cwd);
  const port = process.env.OPTIMIZER_PORT || '8001';

  logger.info(`[OptimizerProcess] Starting Python FastAPI optimizer on 127.0.0.1:${port} using ${pythonBin}`);

  optimizerProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', port],
    {
      cwd,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  optimizerProc.stdout?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim();
    if (line) logger.info(`[Optimizer] ${line}`);
  });

  optimizerProc.stderr?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim();
    if (line) logger.warn(`[Optimizer] ${line}`);
  });

  optimizerProc.on('exit', (code, signal) => {
    logger.warn(`[OptimizerProcess] Exited with code=${code} signal=${signal}`);
    optimizerProc = null;
    if (!isShuttingDown && process.env.NODE_ENV === 'production') {
      logger.info('[OptimizerProcess] Restarting Python optimizer in 5s...');
      setTimeout(() => startOptimizerProcess(), 5000);
    }
  });
}

export function stopOptimizerProcess(): void {
  isShuttingDown = true;
  if (optimizerProc) {
    logger.info('[OptimizerProcess] Stopping Python FastAPI optimizer...');
    optimizerProc.kill('SIGTERM');
    optimizerProc = null;
  }
}

export async function checkOptimizerHealth(): Promise<{ ok: boolean; status?: string }> {
  const url = process.env.OPTIMIZER_URL || 'http://127.0.0.1:8001';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${url}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, status: `HTTP_${res.status}` };
    const data = (await res.json()) as { status?: string };
    return { ok: true, status: data.status || 'ok' };
  } catch {
    return { ok: false, status: 'UNREACHABLE' };
  }
}
