import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSourceLanguage,
  getOrTranslate,
} from '../../src/modules/translation/translation.service.js';
import { getTranslationConfig } from '../../src/config/translation.js';
import { TranslationCache } from '../../src/db/models/index.js';

TranslationCache.findOne = async () => null;
TranslationCache.create = async (row) => row;

describe('Translation language detection & bypass prevention', () => {
  test('detectSourceLanguage detects Hindi Devanagari, Turkish, and falls back to auto', () => {
    assert.equal(detectSourceLanguage('नमस्ते, मुझे अंताल्या के लिए क्रूज चाहिए'), 'hi');
    assert.equal(detectSourceLanguage('İstanbul için otel rezervasyonu'), 'tr');
    assert.equal(detectSourceLanguage('Merhaba, fiyat nedir?'), 'tr');
    assert.equal(detectSourceLanguage('Hello there'), 'auto');
    assert.equal(detectSourceLanguage(''), 'auto');
  });

  test('translation config includes hi, en, and tr', () => {
    const config = getTranslationConfig();
    assert.ok(config.supportedLanguages.includes('en'));
    assert.ok(config.supportedLanguages.includes('tr'));
    assert.ok(config.supportedLanguages.includes('hi'));
  });

  test('Hindi -> English does NOT trigger en->en same-language bypass', async () => {
    const mockClient = {
      translateText: async (req) => {
        assert.equal(req.sourceLanguageCode, 'hi');
        assert.equal(req.targetLanguageCode, 'en');
        return [{ translations: [{ translatedText: 'Hello, how are you?' }] }];
      },
    };
    const res = await getOrTranslate(
      {
        contentType: 'message',
        contentId: '999991',
        fieldName: 'body',
        sourceLanguage: detectSourceLanguage('नमस्ते, आप कैसे हैं?'),
        targetLanguage: 'en',
        sourceText: 'नमस्ते, आप कैसे हैं?',
        scope: 'private',
      },
      { customClient: mockClient },
    );
    assert.equal(res.text, 'Hello, how are you?');
    assert.notEqual(res.bypassed, true);
    assert.equal(res.provider, 'google_cloud_v3');
  });

  test('auto -> English omits sourceLanguageCode so Google auto-detects', async () => {
    const mockClient = {
      translateText: async (req) => {
        assert.equal(req.sourceLanguageCode, undefined);
        assert.equal(req.targetLanguageCode, 'en');
        return [{ translations: [{ translatedText: 'Translated output' }] }];
      },
    };
    const res = await getOrTranslate(
      {
        contentType: 'message',
        contentId: '999992',
        fieldName: 'body',
        sourceLanguage: 'auto',
        targetLanguage: 'en',
        sourceText: 'Plain text check',
        scope: 'private',
      },
      { customClient: mockClient },
    );
    assert.equal(res.text, 'Translated output');
    assert.notEqual(res.bypassed, true);
  });
});
