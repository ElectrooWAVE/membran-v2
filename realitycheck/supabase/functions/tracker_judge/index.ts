import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { nodes } = await req.json();

    if (!nodes || nodes.length === 0) {
      return new Response(
        JSON.stringify({ judgment: "You are a ghost. You haven't done anything trackable recently. Are you even awake?" }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Summarize the top nodes (app usages, active time)
    const summary = nodes
      .slice(0, 100) // prevent huge token payloads
      .map((n: any) => `- ${n.label || 'Unknown Action'} (Type: ${n.type || 'unknown'}, Timestamp: ${n.start_time || 'N/A'})`)
      .join('\n');

    const prompt = `You are a highly analytical, extremely critical, and hyper-observant AI judge. 
Your singular purpose is to monitor everything this user is doing and actively pass real-time judgment on their productivity. 
Do not be polite. Do not encourage them unless they are doing hyper-focused, incredibly complex work.
If they are distracted, lazily surfing the web, or multi-tasking poorly, tear them apart (be sarcastic but professional). 
Limit your judgment to 3 or 4 punching sentences.

Here is their raw, unfiltered activity feed from the last couple of hours:
${summary}

Give me your judgement now:`;

    const openAiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openAiKey) {
      return new Response(JSON.stringify({ error: "Missing OPENAI_API_KEY in Edge Function secrets." }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openAiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [{ role: 'system', content: prompt }],
        temperature: 0.7,
        max_tokens: 150,
      }),
    });

    const data = await response.json();
    const judgment = data.choices[0].message.content.trim();

    return new Response(
      JSON.stringify({ judgment }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
