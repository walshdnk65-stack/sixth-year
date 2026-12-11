// Sends the reminders that are due as Web Push notifications.
// Called every minute by pg_cron (see README); it checks a shared secret kept in the database.
import webpush from 'npm:web-push@3.6.7';
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });

async function keys() {
  let [cfg] = await sql`select vapid_public, vapid_private, cron_secret from push.config where id = 1`;
  if (cfg && !cfg.vapid_public) {
    // First run: make the app's push keys. The private one never leaves the database.
    const k = webpush.generateVAPIDKeys();
    await sql`update push.config set vapid_public = ${k.publicKey}, vapid_private = ${k.privateKey}
              where id = 1 and vapid_public is null`;
    [cfg] = await sql`select vapid_public, vapid_private, cron_secret from push.config where id = 1`;
  }
  return cfg;
}

Deno.serve(async (req) => {
  const cfg = await keys();
  if (!cfg || req.headers.get('x-cron-secret') !== cfg.cron_secret) {
    return new Response('Not allowed', { status: 401 });
  }
  webpush.setVapidDetails('https://sixth-year.vercel.app', cfg.vapid_public, cfg.vapid_private);

  const due = await sql`select * from push.claim_due()`;
  let sent = 0, gone = 0, retry = 0;
  await Promise.all(due.map(async (r) => {
    try {
      await webpush.sendNotification(
        { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
        JSON.stringify({ title: r.title, body: r.body, tag: r.tag, view: r.view, key: r.key }),
        { TTL: 600, urgency: 'high' },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode ?? 0;
      if (status === 404 || status === 410 || status === 403) {
        // The phone has dropped this subscription (or it was made with other keys): forget it.
        gone++;
        await sql`delete from push.subs where endpoint = ${r.endpoint}`;
      } else {
        // Busy or offline: try again next minute while it is still on time.
        retry++;
        await sql`update push.queue set sent_at = null where endpoint = ${r.endpoint} and key = ${r.key}`;
        console.error('push failed', status, String((e as Error).message ?? e).slice(0, 200));
      }
    }
  }));
  if (new Date().getUTCMinutes() === 0) await sql`select push.cleanup()`;
  return Response.json({ due: due.length, sent, gone, retry });
});
