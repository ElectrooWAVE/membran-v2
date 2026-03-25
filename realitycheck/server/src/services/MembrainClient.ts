import axios, { AxiosInstance, AxiosError } from 'axios';

interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

interface AddMemoryPayload {
  content: string;
  tags: string[];
  category?: string;
}

interface JobStatusResponse {
  job_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  result?: {
    status: string;
    memory_id: string;
    action: string;
    memory: {
      id: string;
      content: string;
      tags: string[];
    };
  };
  error: string | null;
}

interface SearchPayload {
  query: string;
  k?: number;
  response_format?: 'raw' | 'interpreted' | 'both';
  keyword_filter?: string;
}

const timestamp = () => new Date().toISOString();

export class MembrainClient {
  private api: AxiosInstance;

  constructor() {
    const baseURL = process.env.MEMBRAIN_API_URL;
    const apiKey = process.env.MEMBRAIN_API_KEY;

    if (!baseURL || !apiKey) {
      throw new Error('Missing MEMBRAIN_API_URL or MEMBRAIN_API_KEY');
    }

    this.api = axios.create({
      baseURL,
      timeout: 15000,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
      },
    });
  }

  // ── Rate-limit-aware request wrapper ────────────────────────────
  private async request<T>(
    method: 'get' | 'post' | 'put' | 'delete',
    url: string,
    data?: unknown,
    retries = 3
  ): Promise<ApiResponse<T>> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res =
          method === 'get'
            ? await this.api.get<T>(url)
            : await this.api[method]<T>(url, data);
        return { data: res.data, error: null };
      } catch (err) {
        const axErr = err as AxiosError;

        // HTTP 429 — rate limited
        if (axErr.response?.status === 429 && attempt < retries) {
          console.error(`[${timestamp()}] MemBrain 429 — retrying in 2s (${attempt + 1}/${retries})`);
          await this.sleep(2000);
          continue;
        }

        if (axErr.response?.status === 429) {
          console.error(`[${timestamp()}] MemBrain 429 — exhausted retries`);
          return { data: null, error: 'Rate limit reached. Please wait a moment.' };
        }

        // HTTP 403 — plan limit
        if (axErr.response?.status === 403) {
          console.error(`[${timestamp()}] MemBrain 403 — plan limit`);
          return { data: null, error: 'Memory limit reached — please upgrade your MemBrain plan.' };
        }

        // Network / timeout
        if (axErr.code === 'ECONNABORTED' || axErr.code === 'ETIMEDOUT' || !axErr.response) {
          console.error(`[${timestamp()}] MemBrain network error: ${axErr.message}`);
          return { data: null, error: 'MemBrain API unreachable. Check your connection.' };
        }

        // Generic error — log response body for debugging
        const responseData = axErr.response?.data;
        console.error(`[${timestamp()}] MemBrain error ${axErr.response?.status}: ${JSON.stringify(responseData)}`);
        return { data: null, error: `MemBrain API error: ${axErr.response?.status}` };
      }
    }

    return { data: null, error: 'Unexpected error in request loop.' };
  }

  // ── Add a memory and poll until complete ────────────────────────
  async addMemory(content: string, tags: string[], category?: string): Promise<ApiResponse<string>> {
    const payload: AddMemoryPayload = { content, tags };
    if (category) payload.category = category;

    const res = await this.request<{ job_id: string; status: string }>('post', '/api/v1/memories', payload);

    if (res.error || !res.data?.job_id) {
      return { data: null, error: res.error ?? 'No job_id returned from MemBrain.' };
    }

    return this.pollJob(res.data.job_id, 0);
  }

  // ── Recursive polling with exponential backoff ──────────────────
  async pollJob(jobId: string, attempt: number): Promise<ApiResponse<string>> {
    const MAX_ATTEMPTS = 12;

    if (attempt >= MAX_ATTEMPTS) {
      console.error(`[${timestamp()}] MemBrain job ${jobId} timed out after ${MAX_ATTEMPTS} attempts`);
      return { data: null, error: 'Memory processing timed out. Try again.' };
    }

    const delay = 1000 * Math.pow(1.5, attempt);
    await this.sleep(delay);

    const res = await this.request<JobStatusResponse>('get', `/api/v1/memories/jobs/${jobId}`);

    if (res.error) return { data: null, error: res.error };
    if (!res.data) return { data: null, error: 'Empty job status response.' };

    if (res.data.status === 'completed' && res.data.result?.memory_id) {
      return { data: res.data.result.memory_id, error: null };
    }

    if (res.data.status === 'failed') {
      console.error(`[${timestamp()}] MemBrain job ${jobId} failed: ${res.data.error}`);
      return { data: null, error: res.data.error ?? 'Memory processing failed.' };
    }

    // Still queued/processing — recurse
    return this.pollJob(jobId, attempt + 1);
  }

  // ── Search memories (POST /api/v1/memories/search) ──────────────
  async searchMemories(
    query: string,
    k: number = 5,
    responseFormat: 'raw' | 'interpreted' | 'both' = 'interpreted',
    keywordFilter?: string
  ): Promise<ApiResponse<unknown>> {
    const payload: SearchPayload = { query, k, response_format: responseFormat };
    if (keywordFilter) payload.keyword_filter = keywordFilter;

    return this.request<unknown>('post', '/api/v1/memories/search', payload);
  }

  // ── Get a single memory ─────────────────────────────────────────
  async getMemory(memoryId: string): Promise<ApiResponse<unknown>> {
    return this.request<unknown>('get', `/api/v1/memories/${encodeURIComponent(memoryId)}`);
  }

  // ── Graph: find path between two memories ───────────────────────
  async getGraphPath(fromId: string, toId: string): Promise<ApiResponse<unknown>> {
    return this.request<unknown>(
      'get',
      `/api/v1/graph/path?from_id=${encodeURIComponent(fromId)}&to_id=${encodeURIComponent(toId)}`
    );
  }

  // ── Graph: neighborhood (memories within N hops) ────────────────
  async getGraphNeighborhood(memoryId: string, hops: number = 2): Promise<ApiResponse<unknown>> {
    return this.request<unknown>(
      'get',
      `/api/v1/graph/neighborhood?memory_id=${encodeURIComponent(memoryId)}&hops=${hops}`
    );
  }

  // ── Graph: hub memories (most connected) ────────────────────────
  async getGraphHubs(limit: number = 10): Promise<ApiResponse<unknown>> {
    return this.request<unknown>('get', `/api/v1/graph/hubs?limit=${limit}`);
  }

  // ── Stats ───────────────────────────────────────────────────────
  async getStats(): Promise<ApiResponse<unknown>> {
    return this.request<unknown>('get', '/api/v1/stats');
  }

  // ── Memory count ────────────────────────────────────────────────
  async getMemoryCount(): Promise<ApiResponse<unknown>> {
    return this.request<unknown>('get', '/api/v1/memories/count');
  }

  // ── Helpers ─────────────────────────────────────────────────────
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const membrain = new MembrainClient();
