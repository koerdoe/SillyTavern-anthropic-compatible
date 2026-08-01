const MAX_PAGES = 20;
const REQUEST_TIMEOUT_MS = 15000;

export const info = {
    id: 'anthropic-compatible',
    name: 'Anthropic Compatible',
    description: 'Fetches model lists from custom Anthropic-compatible endpoints.',
};

function normalizeModels(payload) {
    const source = Array.isArray(payload) ? payload : (payload?.data ?? payload?.models ?? []);
    if (!Array.isArray(source)) {
        return [];
    }

    return source
        .map(model => typeof model === 'string' ? model : (model?.id ?? model?.name))
        .map(model => String(model || '').trim())
        .filter(Boolean);
}

function getModelsUrl(baseUrl) {
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('Base URL must use HTTP or HTTPS.');
    }

    url.pathname = `${url.pathname.replace(/\/+$/, '')}/models`;
    url.search = '';
    url.hash = '';
    return url;
}

export async function init(router) {
    router.post('/models', async (request, response) => {
        const baseUrl = String(request.body?.base_url || '').trim();
        const apiKey = String(request.body?.api_key || '');

        if (!baseUrl || !apiKey) {
            return response.status(400).send({ error: true, message: 'Base URL and API key are required.' });
        }

        let modelsUrl;
        try {
            modelsUrl = getModelsUrl(baseUrl);
        } catch (error) {
            return response.status(400).send({ error: true, message: error.message || 'Invalid Base URL.' });
        }

        try {
            const models = [];

            for (let page = 0; page < MAX_PAGES; page++) {
                const upstream = await fetch(modelsUrl, {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                        'anthropic-version': '2023-06-01',
                        'x-api-key': apiKey,
                    },
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                });

                if (!upstream.ok) {
                    const message = await upstream.text();
                    return response.status(upstream.status).send({
                        error: true,
                        message: message || upstream.statusText || 'The provider rejected the model request.',
                    });
                }

                const payload = await upstream.json();
                models.push(...normalizeModels(payload));

                if (!payload?.has_more || !payload?.last_id) {
                    break;
                }

                modelsUrl.searchParams.set('after_id', payload.last_id);
            }

            return response.send({ data: [...new Set(models)].map(id => ({ id })) });
        } catch (error) {
            const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
            console.error('[Anthropic Compatible] Failed to fetch models:', error);
            return response.status(timedOut ? 504 : 502).send({
                error: true,
                message: timedOut ? 'The model request timed out.' : (error.message || 'Failed to fetch models.'),
            });
        }
    });
}
