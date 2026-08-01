import http from 'node:http';
import { once } from 'node:events';
import yaml from 'yaml';

const MAX_PAGES = 20;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_REQUEST_BYTES = 32 * 1024 * 1024;
const CONNECTION_TTL_MS = 24 * 60 * 60 * 1000;
const BLOCKED_HEADERS = new Set([
    'connection',
    'content-length',
    'host',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);

const connections = new Map();
let proxyServer;
let proxyUrl = '';

export const info = {
    id: 'anthropic-compatible',
    name: 'Anthropic Compatible',
    description: 'Fetches models and applies additional parameters to Anthropic-compatible requests.',
};

function mergeObjectWithYaml(target, yamlString) {
    if (!yamlString) return;
    try {
        const parsed = yaml.parse(yamlString);
        if (Array.isArray(parsed)) {
            for (const item of parsed) {
                if (item && typeof item === 'object' && !Array.isArray(item)) Object.assign(target, item);
            }
        } else if (parsed && typeof parsed === 'object') {
            Object.assign(target, parsed);
        }
    } catch {
        // Match SillyTavern's custom endpoint behavior by ignoring invalid YAML.
    }
}

function excludeKeysByYaml(target, yamlString) {
    if (!yamlString) return;
    try {
        const parsed = yaml.parse(yamlString);
        if (Array.isArray(parsed)) {
            parsed.forEach(key => delete target[key]);
        } else if (parsed && typeof parsed === 'object') {
            Object.keys(parsed).forEach(key => delete target[key]);
        } else if (typeof parsed === 'string') {
            delete target[parsed];
        }
    } catch {
        // Match SillyTavern's custom endpoint behavior by ignoring invalid YAML.
    }
}

function getProviderUrl(baseUrl, path) {
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Base URL must use HTTP or HTTPS.');
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
    url.search = '';
    url.hash = '';
    return url;
}

function getAdditionalHeaders(yamlString) {
    const headers = {};
    mergeObjectWithYaml(headers, yamlString);
    for (const key of Object.keys(headers)) {
        if (BLOCKED_HEADERS.has(key.toLowerCase()) || headers[key] == null) {
            delete headers[key];
        } else {
            headers[key] = String(headers[key]);
        }
    }
    return headers;
}

async function readJsonBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_REQUEST_BYTES) throw new Error('Request body is too large.');
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function writeFetchResponse(upstream, response) {
    response.statusCode = upstream.status === 401 ? 400 : upstream.status;
    response.statusMessage = upstream.statusText;
    for (const name of ['content-type', 'cache-control', 'x-request-id', 'request-id']) {
        const value = upstream.headers.get(name);
        if (value) response.setHeader(name, value);
    }

    if (!upstream.body) return response.end();
    const reader = upstream.body.getReader();
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!response.write(Buffer.from(value))) await once(response, 'drain');
        }
    } finally {
        response.end();
        reader.releaseLock();
    }
}

async function handleProxyRequest(request, response) {
    if (request.method !== 'POST' || !/^\/proxy\/messages\/?$/.test(request.url || '')) {
        response.statusCode = 404;
        return response.end('Not found');
    }

    const token = String(request.headers['x-api-key'] || '');
    const connection = connections.get(token);
    if (!connection || Date.now() - connection.updatedAt > CONNECTION_TTL_MS) {
        connections.delete(token);
        response.statusCode = 401;
        return response.end('Unknown or expired Anthropic Compatible connection.');
    }

    try {
        const body = await readJsonBody(request);
        mergeObjectWithYaml(body, connection.includeBody);
        excludeKeysByYaml(body, connection.excludeBody);

        const headers = {
            'content-type': 'application/json',
            'anthropic-version': String(request.headers['anthropic-version'] || '2023-06-01'),
            'x-api-key': connection.apiKey,
        };
        if (request.headers['anthropic-beta']) headers['anthropic-beta'] = String(request.headers['anthropic-beta']);
        Object.assign(headers, getAdditionalHeaders(connection.includeHeaders));

        const controller = new AbortController();
        response.on('close', () => {
            if (!response.writableEnded) controller.abort();
        });
        const upstream = await fetch(getProviderUrl(connection.baseUrl, 'messages'), {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        await writeFetchResponse(upstream, response);
    } catch (error) {
        console.error('[Anthropic Compatible] Request proxy failed:', error);
        if (!response.headersSent) response.statusCode = error?.name === 'AbortError' ? 499 : 502;
        response.end(error.message || 'Failed to proxy the Anthropic request.');
    }
}

async function startProxyServer() {
    if (proxyServer) return;
    proxyServer = http.createServer((request, response) => void handleProxyRequest(request, response));
    await new Promise((resolve, reject) => {
        proxyServer.once('error', reject);
        proxyServer.listen(0, '127.0.0.1', resolve);
    });
    const address = proxyServer.address();
    proxyUrl = `http://127.0.0.1:${address.port}/proxy`;
    console.log(`[Anthropic Compatible] Request proxy listening on ${proxyUrl}`);
}

function normalizeModels(payload) {
    const source = Array.isArray(payload) ? payload : (payload?.data ?? payload?.models ?? []);
    if (!Array.isArray(source)) return [];
    return source
        .map(model => typeof model === 'string' ? model : (model?.id ?? model?.name))
        .map(model => String(model || '').trim())
        .filter(Boolean);
}

export async function init(router) {
    await startProxyServer();

    router.get('/status', (_request, response) => response.send({ enabled: true, proxy_url: proxyUrl }));

    router.post('/config', (request, response) => {
        const token = String(request.body?.token || '');
        const baseUrl = String(request.body?.base_url || '').trim();
        const apiKey = String(request.body?.api_key || '');
        if (token.length < 16 || !baseUrl || !apiKey) {
            return response.status(400).send({ error: true, message: 'Connection token, Base URL, and API key are required.' });
        }
        try {
            getProviderUrl(baseUrl, 'messages');
        } catch (error) {
            return response.status(400).send({ error: true, message: error.message || 'Invalid Base URL.' });
        }
        connections.set(token, {
            baseUrl,
            apiKey,
            includeBody: String(request.body?.include_body || ''),
            excludeBody: String(request.body?.exclude_body || ''),
            includeHeaders: String(request.body?.include_headers || ''),
            updatedAt: Date.now(),
        });
        return response.send({ enabled: true, proxy_url: proxyUrl });
    });

    router.post('/models', async (request, response) => {
        const baseUrl = String(request.body?.base_url || '').trim();
        const apiKey = String(request.body?.api_key || '');
        if (!baseUrl || !apiKey) {
            return response.status(400).send({ error: true, message: 'Base URL and API key are required.' });
        }

        let modelsUrl;
        try {
            modelsUrl = getProviderUrl(baseUrl, 'models');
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
                if (!payload?.has_more || !payload?.last_id) break;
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

export async function exit() {
    connections.clear();
    if (!proxyServer) return;
    await new Promise(resolve => proxyServer.close(resolve));
    proxyServer = undefined;
    proxyUrl = '';
}
