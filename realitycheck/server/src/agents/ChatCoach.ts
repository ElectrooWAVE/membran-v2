import OpenAI from 'openai';
import { membrain } from '../services/MembrainClient';

interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SYSTEM_PROMPT = `You are a behavioral coach with full access to the user's objective behavioral graph. This graph contains their declared goals, actual screen time telemetry, and AI-inferred causal connections.

Your rules:
- Ground EVERY response in the graph data provided. If the data doesn't support a claim, say so.
- Never give generic advice like 'wake up earlier' — tie all suggestions to specific patterns in their data.
- Reference memory IDs [mem_XXXXX] when citing specific events.
- Keep responses under 150 words. Be direct, warm, and non-judgmental.
- If asked about a time period with no data, say 'I don't have data for that period yet.'
- You can answer questions like: 'Why did I fail last week?', 'When am I most productive?', 'What's my biggest distraction?', 'How did my sleep affect my study?'`;

function getWeekTag(): string {
  const now = new Date();
  const year = now.getFullYear();
  const d = new Date(Date.UTC(year, now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `week.${year}-W${String(weekNo).padStart(2, '0')}`;
}

export async function chatWithCoach(
  userId: string,
  message: string,
  history: ChatMessage[]
): Promise<ApiResponse<string>> {
  if (!message.trim()) {
    return { data: 'Ask me anything about your behavioral patterns', error: null };
  }

  const containerTag = `container.${userId}`;
  const weekTag = getWeekTag();

  // ── Context Injection Pipeline ──────────────────────────────────
  let searchResults: unknown[] = [];
  let hubs: unknown = null;
  let limitedContext = false;

  // 1. Semantic search for relevant memories
  try {
    const searchRes = await membrain.searchMemories(message, 8, 'both');
    if (searchRes.data) {
      searchResults = Array.isArray(searchRes.data) ? searchRes.data : [];
    } else {
      limitedContext = true;
    }
  } catch {
    limitedContext = true;
  }

  // 2. Get structural hub nodes
  try {
    const hubsRes = await membrain.getGraphHubs(8);
    if (hubsRes.data) hubs = hubsRes.data;
  } catch {
    // hubs stay null — non-critical
  }

  // 3. Build augmented system message
  const contextBlock = [
    searchResults.length > 0
      ? `Relevant behavioral data: ${JSON.stringify(searchResults.slice(0, 8))}`
      : 'No relevant memories found for this query.',
    hubs ? `Hub nodes: ${JSON.stringify(hubs)}` : '',
    `Container: ${containerTag}, Week: ${weekTag}`,
  ]
    .filter(Boolean)
    .join('\n');

  const systemMessage = `${SYSTEM_PROMPT}\n\n${contextBlock}`;

  // ── Build conversation for OpenAI ───────────────────────────────
  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemMessage },
    ...history.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user' as const, content: message },
  ];

  // ── Call GPT-4o with 20s timeout ────────────────────────────────
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const completion = await openai.chat.completions.create(
      {
        model: 'gpt-4o',
        max_tokens: 400,
        temperature: 0.6,
        messages,
      },
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    let reply = completion.choices[0]?.message?.content?.trim() ?? '';

    if (!reply) {
      return { data: null, error: 'Coach returned an empty response.' };
    }

    if (limitedContext) {
      reply += '\n\n(limited context)';
    }

    return { data: reply, error: null };
  } catch (err) {
    clearTimeout(timeout);

    if ((err as Error).name === 'AbortError') {
      return {
        data: "I'm taking too long — try a shorter question",
        error: null,
      };
    }

    console.error(`[ChatCoach] OpenAI error: ${(err as Error).message}`);
    return { data: null, error: 'Coach is unavailable right now — try again' };
  }
}
