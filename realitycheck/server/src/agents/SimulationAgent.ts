import OpenAI from 'openai';
import { membrain } from '../services/MembrainClient';
import { supabaseAdmin } from '../middleware/auth';

interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

export interface SimulationScenario {
  id: string;
  title: string;
  change: string;
  predictedOutcomes: string[];
  newGoals: string[];
  membrainNodeIds: string[];
}

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SIMULATION_PROMPT = `You are a Counterfactual Knowledge Graph Reasoning engine. You receive a user's behavioral subgraph showing their actual week. Your job is to identify the single highest-degree negative hub (the behavior causing the most downstream failures) and generate exactly 3 alternate timelines.

For each timeline:
- Change ONLY the identified hub behavior to something constructive
- Trace the realistic downstream effects on sleep, focus, workouts, study sessions
- Generate 2-3 concrete new goals that would logically follow

Output ONLY a valid JSON array (no markdown, no explanation):
[{"id":"sim_1","title":"Short scenario title","change":"What changes","predictedOutcomes":["outcome1","outcome2","outcome3"],"newGoals":["goal1","goal2"]}]`;

export async function generateSimulation(
  userId: string,
  weekTag: string
): Promise<ApiResponse<SimulationScenario[]>> {
  try {
    const containerTag = `container.${userId}`;

    // 1. Get graph export (stats)
    const exportResult = await membrain.getStats();
    if (exportResult.error) {
      return { data: null, error: `Graph export failed: ${exportResult.error}` };
    }

    // 2. Get hubs (negative hubs conceptually, we just fetch highest connected nodes)
    const hubsResult = await membrain.getGraphHubs(10);
    if (hubsResult.error) {
      return { data: null, error: `Hubs export failed: ${hubsResult.error}` };
    }

    const hubsData = hubsResult.data;
    const exportData = exportResult.data;

    const noData = 
      !exportData || 
      (Array.isArray(exportData) && exportData.length === 0) ||
      (typeof exportData === 'object' && Object.keys(exportData as object).length === 0);

    // 3. If no data: abort
    if (noData) {
      return {
        data: null, 
        error: "Not enough behavioral data to simulate. Come back after a full week of tracking."
      };
    }

    // 4. Call GPT-4o
    const graphSlice = Array.isArray(exportData)
      ? (exportData as unknown[]).slice(0, 60)
      : exportData;

    const userMessage = `Graph Export: ${JSON.stringify(graphSlice)}
Negative Hubs: ${JSON.stringify(hubsData)}
Container: ${containerTag}, Week: ${weekTag}`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 1000,
      temperature: 0.7,
      messages: [
        { role: 'system', content: SIMULATION_PROMPT },
        { role: 'user', content: userMessage }
      ]
    });

    const aiRes = completion.choices[0]?.message?.content?.trim();
    if (!aiRes) {
      return { data: null, error: "AI returned empty simulation" };
    }

    // 5. Parse JSON response
    let scenarios: any[];
    try {
      // Clean potential markdown blocks
      const cleanJson = aiRes.replace(/```json/g, '').replace(/```/g, '').trim();
      scenarios = JSON.parse(cleanJson);
      
      if (!Array.isArray(scenarios)) {
        throw new Error("AI did not return an array");
      }
    } catch {
      return { data: null, error: "Failed to parse AI simulation format. Try again." };
    }

    const validScenarios: SimulationScenario[] = [];

    // 6. Add hypothetical memories to MemBrain
    for (const sc of scenarios) {
      const scenarioContent = `Simulated Timeline: ${sc.title}. Change: ${sc.change}. Predicted Outcomes: ${sc.predictedOutcomes?.join(', ')}. New Goals: ${sc.newGoals?.join(', ')}`;
      const tags = [
        'type.simulation',
        'status.hypothetical',
        containerTag,
        weekTag
      ];

      let memId = `sim_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      const memRes = await membrain.addMemory(scenarioContent, tags, 'simulation');
      if (!memRes.error && typeof memRes.data === 'string') {
        memId = memRes.data;
      }

      validScenarios.push({
        id: sc.id || memId,
        title: sc.title,
        change: sc.change,
        predictedOutcomes: sc.predictedOutcomes || [],
        newGoals: sc.newGoals || [],
        membrainNodeIds: [memId]
      });
    }

    // 7. Save to simulations table in Supabase
    await supabaseAdmin
      .from('simulations')
      .upsert({
        user_id: userId,
        source_week: weekTag,
        scenario_json: validScenarios,
        membrain_memory_ids: validScenarios.flatMap(s => s.membrainNodeIds),
        committed: false,
      }, { onConflict: 'user_id,source_week' });

    // 8. Return scenarios
    return { data: validScenarios, error: null };

  } catch (err) {
    console.error(`[SimulationAgent] Error: ${(err as Error).message}`);
    return { data: null, error: "An unexpected error occurred generating simulations." };
  }
}
