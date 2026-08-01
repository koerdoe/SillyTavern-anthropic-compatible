import { eventSource, event_types, getRequestHeaders, saveSettingsDebounced } from '/script.js';
import { extension_settings } from '/scripts/extensions.js';
import { oai_settings } from '/scripts/openai.js';

const MODULE_NAME = 'anthropic_compatible';
const SOURCE_ID = 'anthropic_compatible';
const NATIVE_SOURCE = 'claude';
const DEFAULT_MODEL = 'claude-sonnet-4-5';

let isActive = false;
let applyingSettings = false;

function getSettings() {
    extension_settings[MODULE_NAME] ??= {};
    const settings = extension_settings[MODULE_NAME];
    const legacyCompatible = settings.mode === 'compatible';

    // Migrate the original in-form mode switch settings.
    settings.selected = Boolean(settings.selected ?? legacyCompatible);
    settings.baseUrl = String(settings.baseUrl || '');
    settings.apiKey = String(settings.apiKey ?? (legacyCompatible ? oai_settings.proxy_password : '') ?? '');
    settings.model = String(settings.model || DEFAULT_MODEL);
    settings.models = Array.isArray(settings.models) ? settings.models.map(String).filter(Boolean) : [];
    settings.nativeConnection ??= legacyCompatible ? {
        reverseProxy: '',
        proxyPassword: '',
        claudeModel: String(settings.officialModel || DEFAULT_MODEL),
    } : null;
    delete settings.mode;
    delete settings.officialModel;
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
    if (!existing.length) {
        select.append($('<option>', {
            value: model,
            text: `${model} (compatible)`,
            'data-anthropic-compatible-model': 'true',
        }));
    }
}

function removeCompatibleModelOptions() {
    $('#model_claude_select option[data-anthropic-compatible-model="true"]').remove();
}

function removeRestoredModelOptions(exceptModel = '') {
    $('#model_claude_select option[data-anthropic-compatible-restored="true"]')
        .filter((_, option) => option.value !== exceptModel)
        .remove();
}

function renderModelList() {
    const settings = getSettings();
    const models = [...new Set(settings.models)].sort((a, b) => a.localeCompare(b));
    const list = $('#anthropic_compatible_model_list').empty();

    for (const model of models) {
        list.append($('<option>', { value: model }));
    }

    $('#anthropic_compatible_model_status').text(models.length
        ? `${models.length} models available. You can also enter a custom model ID.`
        : 'Enter a model ID or fetch models from the provider.');
}

function renderState() {
    const settings = getSettings();
    $('#claude_form').toggleClass('anthropic-compatible-active', isActive);
    $('#openai_reverse_proxy').closest('.inline-drawer').toggleClass('anthropic-compatible-hidden', isActive);
    $('#ReverseProxyWarningMessage').toggleClass('anthropic-compatible-hidden', isActive);
    $('#anthropic_compatible_base_url').val(settings.baseUrl);
    $('#anthropic_compatible_api_key').val(settings.apiKey);
    $('#anthropic_compatible_model').val(settings.model);
    renderModelList();
}

function captureNativeConnection() {
    const settings = getSettings();
    const claudeModel = String(oai_settings.claude_model || $('#model_claude_select').val() || DEFAULT_MODEL);
    removeRestoredModelOptions(claudeModel);
    settings.nativeConnection = {
        reverseProxy: String(oai_settings.reverse_proxy || $('#openai_reverse_proxy').val() || ''),
        proxyPassword: String(oai_settings.proxy_password || $('#openai_proxy_password').val() || ''),
        claudeModel,
    };
}

function applyCompatibleConnection() {
    const settings = getSettings();
    removeCompatibleModelOptions();
    ensureModelOption(settings.model);
    setNativeInput('#openai_reverse_proxy', settings.baseUrl);
    setNativeInput('#openai_proxy_password', settings.apiKey);
    setNativeInput('#model_claude_select', settings.model, 'change');
}

function restoreNativeConnection() {
    const native = getSettings().nativeConnection;
    if (!native) {
        setNativeInput('#openai_reverse_proxy', '');
        setNativeInput('#openai_proxy_password', '');
        removeCompatibleModelOptions();
        removeRestoredModelOptions();
        return;
    }

    setNativeInput('#openai_reverse_proxy', native.reverseProxy);
    setNativeInput('#openai_proxy_password', native.proxyPassword);
    removeCompatibleModelOptions();
    removeRestoredModelOptions(native.claudeModel);
    if (!$('#model_claude_select option').filter((_, option) => option.value === native.claudeModel).length) {
        $('#model_claude_select').append($('<option>', {
            value: native.claudeModel,
            text: native.claudeModel,
            'data-anthropic-compatible-restored': 'true',
        }));
    }
    setNativeInput('#model_claude_select', native.claudeModel, 'change');
}

function enterCompatibleSource({ capture = true } = {}) {
    const settings = getSettings();
    if (capture && !isActive) {
        captureNativeConnection();
    }

    settings.selected = true;
    isActive = true;
    applyingSettings = true;
    try {
        applyCompatibleConnection();
        renderState();
    } finally {
        applyingSettings = false;
    }
    saveSettingsDebounced();
}

function leaveCompatibleSource() {
    if (!isActive) {
        getSettings().selected = false;
        return;
    }

    const settings = getSettings();
    settings.selected = false;
    isActive = false;
    applyingSettings = true;
    try {
        restoreNativeConnection();
        renderState();
    } finally {
        applyingSettings = false;
    }
    saveSettingsDebounced();
}

function addSourceOption() {
    const source = document.querySelector('#chat_completion_source');
    if (!source || source.querySelector(`option[value="${SOURCE_ID}"]`)) {
        return;
    }

    const claudeOption = source.querySelector('option[value="claude"]');
    const option = new Option('Anthropic Compatible', SOURCE_ID);
    option.dataset.anthropicCompatible = 'true';
    claudeOption?.after(option);

    // SillyTavern must see "claude" while handling the event so all native
    // Claude request, preset, tokenizer, and streaming branches stay active.
    source.addEventListener('change', () => {
        const selected = source.options[source.selectedIndex];
        if (selected?.dataset.anthropicCompatible === 'true') {
            enterCompatibleSource();
            selected.value = NATIVE_SOURCE;
            queueMicrotask(() => {
                selected.value = SOURCE_ID;
                selected.selected = true;
            });
        } else {
            leaveCompatibleSource();
        }
    }, true);
}

function extractModels(payload) {
    const source = Array.isArray(payload) ? payload : (payload?.data ?? payload?.models ?? []);
    return Array.isArray(source)
        ? source.map(model => typeof model === 'string' ? model : (model?.id ?? model?.name)).map(String).filter(Boolean)
        : [];
}

async function fetchModels() {
    const settings = getSettings();
    const baseUrl = String($('#anthropic_compatible_base_url').val() || settings.baseUrl).trim().replace(/\/+$/, '');
    const apiKey = String($('#anthropic_compatible_api_key').val() || settings.apiKey);

    if (!baseUrl || !apiKey) {
        toastr.warning('Enter the Base URL and API key first.');
        return;
    }

    settings.baseUrl = baseUrl;
    settings.apiKey = apiKey;
    applyCompatibleConnection();

    const button = $('#anthropic_compatible_fetch_models');
    button.prop('disabled', true).addClass('fa-spin');
    $('#anthropic_compatible_model_status').text('Fetching models...');

    try {
        const response = await fetch('/api/plugins/anthropic-compatible/models', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ base_url: baseUrl, api_key: apiKey }),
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
        const pluginHint = /not found|404/i.test(error.message || '')
            ? ' Enable server plugins in config.yaml and restart SillyTavern.'
            : '';
        toastr.error(`${error.message || 'Failed to fetch models.'}${pluginHint}`);
    } finally {
        button.prop('disabled', false).removeClass('fa-spin');
    }
}

function bindEvents() {
    $('#anthropic_compatible_base_url').on('input', function () {
        const settings = getSettings();
        settings.baseUrl = String($(this).val()).trim().replace(/\/+$/, '');
        if (isActive) setNativeInput('#openai_reverse_proxy', settings.baseUrl);
        saveSettingsDebounced();
    });

    $('#anthropic_compatible_api_key').on('input', function () {
        const settings = getSettings();
        settings.apiKey = String($(this).val());
        if (isActive) setNativeInput('#openai_proxy_password', settings.apiKey);
        saveSettingsDebounced();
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
        if (isActive) {
            removeCompatibleModelOptions();
            ensureModelOption(settings.model);
            setNativeInput('#model_claude_select', settings.model, 'change');
        }
        saveSettingsDebounced();
    });

    $('#model_claude_select').on('change.anthropic-compatible', function () {
        if (!isActive || applyingSettings) return;
        const model = String($(this).val() || '');
        if (model) {
            getSettings().model = model;
            $('#anthropic_compatible_model').val(model);
            saveSettingsDebounced();
        }
    });
}

async function init() {
    if ($('#anthropic_compatible_settings').length || !$('#claude_form').length) {
        return;
    }

    const templateResponse = await fetch(new URL('./settings.html', import.meta.url));
    if (!templateResponse.ok) {
        throw new Error(`Failed to load Anthropic Compatible settings: ${templateResponse.statusText}`);
    }

    $('#claude_form').prepend(await templateResponse.text());
    addSourceOption();
    bindEvents();

    const settings = getSettings();
    if (settings.selected && oai_settings.chat_completion_source === NATIVE_SOURCE) {
        enterCompatibleSource({ capture: false });
        const option = document.querySelector(`#chat_completion_source option[value="${SOURCE_ID}"]`);
        if (option) option.selected = true;
    } else {
        settings.selected = false;
        renderState();
    }
}

eventSource.on(event_types.APP_READY, init);
