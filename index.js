import { eventSource, event_types, getRequestHeaders, saveSettingsDebounced } from '/script.js';
import { extension_settings } from '/scripts/extensions.js';
import { oai_settings } from '/scripts/openai.js';

const MODULE_NAME = 'anthropic_compatible';
const MODE_OFFICIAL = 'official';
const MODE_COMPATIBLE = 'compatible';
const DEFAULT_MODEL = 'claude-sonnet-4-5';

let applyingSettings = false;

function getSettings() {
    extension_settings[MODULE_NAME] ??= {
        mode: MODE_OFFICIAL,
        baseUrl: '',
        model: DEFAULT_MODEL,
        models: [],
        officialModel: '',
    };

    const settings = extension_settings[MODULE_NAME];
    settings.mode = settings.mode === MODE_COMPATIBLE ? MODE_COMPATIBLE : MODE_OFFICIAL;
    settings.baseUrl = String(settings.baseUrl || '');
    settings.model = String(settings.model || DEFAULT_MODEL);
    settings.models = Array.isArray(settings.models) ? settings.models.map(String).filter(Boolean) : [];
    settings.officialModel = String(settings.officialModel || '');
    return settings;
}

function setNativeInput(selector, value, eventName = 'input') {
    const element = $(selector);
    if (!element.length || String(element.val() || '') === String(value || '')) {
        return;
    }

    element.val(value).trigger(eventName);
}

function ensureModelOption(model) {
    if (!model) {
        return;
    }

    const select = $('#model_claude_select');
    const existing = select.find('option').filter((_, option) => option.value === model);
    if (existing.length) {
        return;
    }

    select.append($('<option>', {
        value: model,
        text: `${model} (compatible)`,
        'data-anthropic-compatible': 'true',
    }));
}

function removeCompatibleModelOptions(exceptModel = '') {
    $('#model_claude_select option[data-anthropic-compatible="true"]').filter((_, option) => option.value !== exceptModel).remove();
}

function renderModelList() {
    const settings = getSettings();
    const models = [...new Set(settings.models)].sort((a, b) => a.localeCompare(b));
    const list = $('#anthropic_compatible_model_list').empty();

    for (const model of models) {
        list.append($('<option>', { value: model }));
    }

    if (models.length) {
        $('#anthropic_compatible_model_status').text(`${models.length} models available. You can also enter a custom model ID.`);
    }
}

function extractModels(payload) {
    const source = Array.isArray(payload) ? payload : (payload?.data ?? payload?.models ?? []);
    if (!Array.isArray(source)) {
        return [];
    }

    return source
        .map(model => typeof model === 'string' ? model : (model?.id ?? model?.name))
        .map(String)
        .filter(Boolean);
}

async function fetchModels() {
    const settings = getSettings();
    const baseUrl = String($('#anthropic_compatible_base_url').val() || settings.baseUrl).trim().replace(/\/+$/, '');
    const apiKey = String($('#anthropic_compatible_api_key').val() || $('#openai_proxy_password').val() || oai_settings.proxy_password || '');

    if (!baseUrl) {
        toastr.warning('Enter the Anthropic-compatible Base URL first.');
        return;
    }

    if (!apiKey) {
        toastr.warning('Enter the API key first.');
        return;
    }

    settings.baseUrl = baseUrl;
    setNativeInput('#openai_reverse_proxy', baseUrl);
    setNativeInput('#openai_proxy_password', apiKey);

    const button = $('#anthropic_compatible_fetch_models');
    button.prop('disabled', true).addClass('fa-spin');
    $('#anthropic_compatible_model_status').text('Fetching models...');

    try {
        const response = await fetch('/api/plugins/anthropic-compatible/models', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                base_url: baseUrl,
                api_key: apiKey,
            }),
            cache: 'no-cache',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(payload?.message || response.statusText || 'Failed to fetch models.');
        }

        const models = extractModels(payload);
        if (!models.length) {
            throw new Error('The provider returned no models. You can still enter a model ID manually.');
        }

        settings.models = models;
        renderModelList();
        saveSettingsDebounced();
        toastr.success(`Loaded ${models.length} models.`);
    } catch (error) {
        console.error('Failed to fetch Anthropic-compatible models:', error);
        $('#anthropic_compatible_model_status').text('Model fetch failed. You can still enter a model ID manually.');
        const message = error.message || 'Failed to fetch models.';
        const pluginHint = /not found|404/i.test(message)
            ? ' Enable server plugins in config.yaml and restart SillyTavern. Manual model entry is still available.'
            : '';
        toastr.error(`${message}${pluginHint}`);
    } finally {
        button.prop('disabled', false).removeClass('fa-spin');
    }
}

function applyCompatibleConnection() {
    const settings = getSettings();
    ensureModelOption(settings.model);
    setNativeInput('#openai_reverse_proxy', settings.baseUrl);
    setNativeInput('#openai_proxy_password', String($('#anthropic_compatible_api_key').val() || oai_settings.proxy_password || ''));
    setNativeInput('#model_claude_select', settings.model, 'change');
}

function applyOfficialConnection() {
    const settings = getSettings();
    setNativeInput('#openai_reverse_proxy', '');

    const model = settings.officialModel || DEFAULT_MODEL;
    setNativeInput('#model_claude_select', model, 'change');
    removeCompatibleModelOptions();
}

function renderState() {
    const settings = getSettings();
    const compatible = settings.mode === MODE_COMPATIBLE;

    $('#anthropic_mode_official').toggleClass('active', !compatible).attr('aria-pressed', String(!compatible));
    $('#anthropic_mode_compatible').toggleClass('active', compatible).attr('aria-pressed', String(compatible));
    $('#anthropic_compatible_fields').toggle(compatible);
    $('#anthropic_compatible_badge').text(compatible ? 'Compatible' : 'Official');
    $('#anthropic_compatible_base_url').val(settings.baseUrl);
    $('#anthropic_compatible_model').val(settings.model);
    renderModelList();

    if (compatible) {
        $('#anthropic_compatible_api_key').val(String($('#openai_proxy_password').val() || oai_settings.proxy_password || ''));
    } else {
        $('#anthropic_compatible_api_key').val('');
    }
}

function setMode(mode) {
    const settings = getSettings();
    if (settings.mode === mode) {
        return;
    }

    if (mode === MODE_COMPATIBLE) {
        settings.officialModel = String(oai_settings.claude_model || $('#model_claude_select').val() || DEFAULT_MODEL);
        settings.mode = MODE_COMPATIBLE;
        applyCompatibleConnection();
    } else {
        settings.baseUrl = String($('#anthropic_compatible_base_url').val() || settings.baseUrl);
        settings.model = String($('#anthropic_compatible_model').val() || settings.model);
        settings.mode = MODE_OFFICIAL;
        applyOfficialConnection();
    }

    renderState();
    saveSettingsDebounced();
}

function bindEvents() {
    $('#anthropic_mode_official').on('click', () => setMode(MODE_OFFICIAL));
    $('#anthropic_mode_compatible').on('click', () => setMode(MODE_COMPATIBLE));

    $('#anthropic_compatible_base_url').on('input', function () {
        const settings = getSettings();
        settings.baseUrl = String($(this).val()).trim().replace(/\/+$/, '');
        setNativeInput('#openai_reverse_proxy', settings.baseUrl);
        saveSettingsDebounced();
    });

    $('#anthropic_compatible_api_key').on('input', function () {
        setNativeInput('#openai_proxy_password', String($(this).val()));
    });

    $('#openai_reverse_proxy').on('input.anthropic-compatible', function () {
        const settings = getSettings();
        if (settings.mode !== MODE_COMPATIBLE || applyingSettings) {
            return;
        }

        settings.baseUrl = String($(this).val() || '');
        $('#anthropic_compatible_base_url').val(settings.baseUrl);
        saveSettingsDebounced();
    });

    $('#openai_proxy_password').on('input.anthropic-compatible', function () {
        if (getSettings().mode !== MODE_COMPATIBLE || applyingSettings) {
            return;
        }

        $('#anthropic_compatible_api_key').val(String($(this).val() || ''));
    });

    $('#anthropic_compatible_api_key_show').on('click', function () {
        const input = $('#anthropic_compatible_api_key');
        const show = input.attr('type') === 'password';
        input.attr('type', show ? 'text' : 'password');
        $(this)
            .toggleClass('fa-eye-slash', !show)
            .toggleClass('fa-eye', show)
            .attr('title', show ? 'Hide API key' : 'Show API key')
            .attr('aria-label', show ? 'Hide API key' : 'Show API key');
    });

    $('#anthropic_compatible_fetch_models').on('click', fetchModels);

    $('#anthropic_compatible_model').on('input', function () {
        const settings = getSettings();
        settings.model = String($(this).val()).trim();
        removeCompatibleModelOptions(settings.model);
        ensureModelOption(settings.model);
        setNativeInput('#model_claude_select', settings.model, 'change');
        saveSettingsDebounced();
    });

    $('#model_claude_select').on('change.anthropic-compatible', function () {
        if (applyingSettings) {
            return;
        }

        const settings = getSettings();
        const model = String($(this).val() || '');
        if (settings.mode === MODE_COMPATIBLE) {
            settings.model = model || settings.model;
            $('#anthropic_compatible_model').val(settings.model);
        } else if (model) {
            settings.officialModel = model;
        }
        saveSettingsDebounced();
    });
}

async function init() {
    if ($('#anthropic_compatible_settings').length || !$('#claude_form').length) {
        return;
    }

    const templateUrl = new URL('./settings.html', import.meta.url);
    const templateResponse = await fetch(templateUrl);
    if (!templateResponse.ok) {
        throw new Error(`Failed to load Anthropic Compatible settings: ${templateResponse.statusText}`);
    }

    const html = await templateResponse.text();
    $('#claude_form').prepend(html);
    bindEvents();

    applyingSettings = true;
    try {
        if (getSettings().mode === MODE_COMPATIBLE) {
            applyCompatibleConnection();
        }
        renderState();
    } finally {
        applyingSettings = false;
    }
}

eventSource.on(event_types.APP_READY, init);
