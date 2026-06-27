// GET /api/v1/models — no auth required (some clients like CherryStudio fetch without token)
export async function GET() {
  const now = Math.floor(Date.now() / 1000);

  const models = [
    // OpenAI via Anything
    { id: 'gpt-4', object: 'model', created: now, owned_by: 'openai' },
    { id: 'o3', object: 'model', created: now, owned_by: 'openai' },
    { id: 'gpt-oss', object: 'model', created: now, owned_by: 'openai' },
    // Anthropic via Anything
    { id: 'claude-haiku', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-sonnet-4', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-sonnet-4-5', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-opus-4-1', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-opus-4-6', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-opus-4-7', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-opus-4-8', object: 'model', created: now, owned_by: 'anthropic' },
    { id: 'claude-fable-5', object: 'model', created: now, owned_by: 'anthropic' },
  ];

  return Response.json(
    { object: 'list', data: models },
    {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    }
  );
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
