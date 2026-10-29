import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publishAcceptedLead } from '../site/lead-tracking.js';

test('only a confirmed save produces a production lead event without contact data', () => {
  const layer = [];
  for (const result of [null, {}, { leadAccepted: false }, { error: 'failed' }]) assert.equal(publishAcceptedLead(result, layer), false);
  assert.equal(layer.length, 0);
  assert.equal(publishAcceptedLead({ leadAccepted: true, email: 'private@example.com', phone: '4165550100' }, layer), true);
  assert.deepEqual(layer, [{ event: 'generate_lead', project: 'navera-mayfield-village', form_name: 'navera_registration', is_test: false }]);
  assert.ok(!JSON.stringify(layer).includes('private@example.com'));
});

test('accepted test enquiries cannot emit the Google Ads production trigger event', () => {
  const layer = [];
  publishAcceptedLead({ leadAccepted: true }, layer, { isTest: true });
  assert.equal(layer.length, 1);
  assert.equal(layer[0].event, 'generate_lead_test');
  assert.equal(layer[0].is_test, true);
  assert.equal(layer.filter(item => item.event === 'generate_lead').length, 0);
});
