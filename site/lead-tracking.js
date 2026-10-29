// Send only non-contact metadata. Test enquiries have their own event so the
// production Google Ads trigger can listen exclusively to generate_lead.
export function publishAcceptedLead(result, layer, { isTest = false } = {}) {
  if (result?.leadAccepted !== true) return false;
  layer.push({
    event: isTest ? 'generate_lead_test' : 'generate_lead',
    project: 'navera-mayfield-village',
    form_name: 'navera_registration',
    is_test: isTest,
  });
  return true;
}
