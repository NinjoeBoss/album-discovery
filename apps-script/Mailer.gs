/**
 * Club Music mailer
 *
 * The only job Apps Script still has since the app moved to Supabase (Nov 2026):
 * sign in codes come from Jonathan's Gmail. The Supabase server posts
 *   { action: 'mail', secret, to, subject, body, html }
 * to this project's "Github" web app deployment and this sends it, but only to a
 * club member's address (Members.gs, private) and only with the secret in
 * MailerSecret.gs (written by the deploy job, never committed).
 */

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (String(req.action || '') !== 'mail') throw new Error('Unknown action.');
    out = { ok: true, result: adMailerSend_(req) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** A plain GET (or the deploy job's health check) just says the mailer is up. */
function doGet() {
  return ContentService.createTextOutput('Club Music mailer: up');
}

/** Sends one email for the Supabase server. Returns true. */
function adMailerSend_(req) {
  var secret = typeof AD_MAILER_SECRET === 'string' ? AD_MAILER_SECRET : '';
  if (!secret || secret.length < 32 || String(req.secret || '') !== secret) throw new Error('Not allowed.');
  var to = String(req.to || '').trim().toLowerCase();
  if (!AD_MEMBER_EMAILS[to]) throw new Error('Not a club address.');
  var msg = { to: to, name: 'Club Music', subject: String(req.subject || '').slice(0, 200), body: String(req.body || '').slice(0, 5000) };
  if (req.html) msg.htmlBody = String(req.html).slice(0, 10000);
  MailApp.sendEmail(msg);
  return true;
}

/**
 * Leftover hourly trigger from the old sheet's Comment of the day. The first time
 * it fires after this update it removes its own trigger, so nothing runs against
 * the retired sheet any more.
 */
function pickCommentOfTheDay() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'pickCommentOfTheDay') ScriptApp.deleteTrigger(t);
  });
}
