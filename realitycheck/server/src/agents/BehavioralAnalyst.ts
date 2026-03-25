import OpenAI from 'openai';
import { membrain } from '../services/MembrainClient';

interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SYSTEM_PROMPT = `You are an elite behavioral psychology AI using Self-Determination Theory and BJ Fogg's B=MAP model. You analyze a user's weekly behavioral graph — their declared goals vs their actual screen time and digital behavior. Your job is to identify the Reality Gap.

Rules:
- NEVER blame the user's motivation or willpower
- ALWAYS find systemic, environmental causes (e.g., late screen time → poor sleep → missed morning workout)
- Cite specific memory IDs in format [mem_XXXXX] to ground your analysis
- Write in second person ('You') with a warm, coaching tone
- Structure: 1) Key Finding (1 sentence), 2) Root Cause Chain (3-4 sentences with IDs), 3) One Actionable Change (1-2 sentences)
- Keep total length under 200 words`;

export async function generateRealityReport(
  userId: string,
  weekTag: string
): Promise<ApiResponse<string>> {
  try {
    const containerTag = `container.${userId}`;

    // 1. Get graph hubs
    const hubsResult = await membrain.getGraphHubs(10);

    if (hubsResult.error) {
      return { data: null, error: `MemBrain hubs failed: ${hubsResult.error}` };
    }

    // 2. Get graph export
    const exportResult = await membrain.getStats();

    if (exportResult.error) {
      return { data: null, error: `MemBrain export failed: ${exportResult.error}` };
    }

    // 3. If both return empty data
    const hubsData = hubsResult.data;
    const exportData = exportResult.data;

    const hubsEmpty =
      !hubsData ||
      (Array.isArray(hubsData) && hubsData.length === 0) ||
      (typeof hubsData === 'object' && Object.keys(hubsData as object).length === 0);

    const exportEmpty =
      !exportData ||
      (Array.isArray(exportData) && exportData.length === 0) ||
      (typeof exportData === 'object' && Object.keys(exportData as object).length === 0);

    if (hubsEmpty && exportEmpty) {
      return {
        data: 'No behavioral data recorded this week yet. Start logging goals and the app will capture your screen time automatically.',
        error: null,
      };
    }

    // 4. Build user message
    const graphSlice = Array.isArray(exportData)
      ? (exportData as unknown[]).slice(0, 50)
      : exportData;

    const userMessage = `Weekly Hub Data: ${JSON.stringify(hubsData)}
Full Graph Export: ${JSON.stringify(graphSlice)}
Container: ${containerTag}, Week: ${weekTag}
Generate the Reality Report.`;

    // 5. Call GPT-4o with 30s timeout
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const completion = await openai.chat.completions.create(
        {
          model: 'gpt-4o',
          max_tokens: 800,
          temperature: 0.4,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userMessage },
          ],
        },
        { signal: controller.signal }
      );

      clearTimeout(timeout);

      const report = completion.choices[0]?.message?.content?.trim();

      if (!report) {
        return { data: null, error: 'AI returned an empty response. Please try again.' };
      }

      return { data: report, error: null };
    } catch (aiErr) {
      clearTimeout(timeout);

      if ((aiErr as Error).name === 'AbortError') {
        return { data: null, error: 'AI analysis timed out. Please try again.' };
      }

      console.error(`[BehavioralAnalyst] OpenAI error: ${(aiErr as Error).message}`);
      return { data: null, error: 'AI analysis failed. Please try again later.' };
    }
  } catch (err) {
    console.error(`[BehavioralAnalyst] Unexpected error: ${(err as Error).message}`);
    return { data: null, error: 'Failed to generate report.' };
  }
}
