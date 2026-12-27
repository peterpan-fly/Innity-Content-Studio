import { ModelError, checkAi, checkImages, findImageModel, listAiModels, listImageModels, type AiConfig } from "@ics/ai";
import { seal } from "@ics/commerce";
import { CrawlError, FETCH_LIMITS, checkUrl } from "@ics/crawler";
import { schema, type AppDb, type Tx } from "@ics/db";
import {
  AI_PROVIDERS, AppError, NEEDS_ACCEPT, PartnerChannel, SettingsCommand, aiAddress, describeChange, staysInMalaysia,
  type AiSaved, type AiTarget, type ImageSaved, type Me, type PartnerSaved, type SettingsView,
} from "@ics/schemas";
import { desc, eq } from "drizzle-orm";
import type { AiSource } from "./ai-source.ts";
import { loadPolicy } from "./state.ts";

const { platformSetting: setting, platformLog } = schema;
const partnerKey = (channel: PartnerChannel) => `partner:${channel}`;
const end = (key: string) => (key.length >= 12 ? key.slice(-4) : "");

export interface SettingsOptions {
  db: AppDb;
  ai: AiSource;
  secret: string | null;
  serverAi: { provider: string; model: string } | null;
  serverImages: { provider: string; model: string } | null;
  allowPrivate?: readonly string[];
  readMe: (tx: Tx, userId: string) => Promise<Me>;
}
/** Innity's own settings. To everyone but a platform admin they don't exist. */
export function createSettings({ db, ai, secret, serverAi, serverImages, allowPrivate, readMe }: SettingsOptions) {
  const asAdmin = <T>(userId: string, fn: (tx: Tx, me: Me) => Promise<T>) =>
    db.asUser(userId, async (tx) => {
      const me = await readMe(tx, userId);
      if (me.platformRole !== "platform_admin") throw new AppError("not_found", "That wasn't found.");
      return fn(tx, me);
    });
  // Both values are given in full: reading them back through `excluded` would need the right to read `sealed`.
  const put = async (tx: Tx, me: Me, key: string, value: unknown, sealed?: string | null) => {
    const row = { value, updatedBy: me.name, updatedAt: new Date(), ...(sealed !== undefined && { sealed }) };
    await tx.insert(setting).values({ key, ...row }).onConflictDoUpdate({ target: setting.key, set: row });
  };
  const note = (tx: Tx, me: Me, cmd: SettingsCommand) => tx.insert(platformLog).values({ actorUserId: me.id, actorLabel: me.name, what: describeChange(cmd) });
  const needSecret = () => {
    if (!secret) throw new AppError("conflict", "This server can't keep keys yet. Set CHANNEL_SECRET_KEY on the server first.");
    return secret;
  };
  const words = (e: unknown): never => {
    if (e instanceof ModelError || e instanceof CrawlError) throw new AppError("conflict", e.message);
    throw e;
  };

  /** Puts together where to send and which key to use. A saved key is only ever used at the address it was saved for. */
  async function connection(userId: string, cmd: AiTarget & { key?: string }, forImages = false): Promise<Omit<AiConfig, "model">> {
    const { problem, ...address } = aiAddress(cmd);
    if (problem) throw new AppError("invalid", problem);
    if (AI_PROVIDERS[cmd.provider].address) {
      const url = new URL(address.baseUrl!);
      try {
        if (!checkUrl(url, { ...FETCH_LIMITS, allowPrivate }) && url.protocol !== "https:") throw new CrawlError("The address must start with https://.");
      } catch (e) {
        throw new AppError("invalid", (e as Error).message);
      }
    }
    const [writer, drawer] = await asAdmin(userId, async (tx) => [await ai.sealedFor(tx), await ai.imageKey(tx)] as const);
    if (cmd.key) return { provider: cmd.provider, ...address, apiKey: cmd.key };
    // Pictures may use the key of the AI service, as long as it goes to the same place.
    const saved = [forImages && drawer ? ai.openImages(drawer) : null, writer ? ai.open(writer) : null];
    const old = saved.find((o) => o?.apiKey && o.provider === cmd.provider && (!AI_PROVIDERS[cmd.provider].address || o.baseUrl === address.baseUrl));
    if (!old) throw new AppError("invalid", "Enter the API key.");
    return { provider: cmd.provider, ...address, apiKey: old.apiKey };
  }

  /** What the screen may see of a saved service. */
  const shown = (cmd: AiTarget, config: AiConfig): AiSaved => ({ provider: cmd.provider, model: config.model, region: config.region, place: cmd.place, baseUrl: AI_PROVIDERS[cmd.provider].address && config.baseUrl, keyEnd: end(config.apiKey!) });
  /**
   * One key is enough when its provider also makes pictures. A picture service that somebody chose by
   * hand, or turned off, stays as it is.
   */
  async function followWithImages(tx: Tx, me: Me, cmd: AiTarget, found: AiConfig | null) {
    const [row] = await tx.select({ value: setting.value }).from(setting).where(eq(setting.key, "image"));
    const now = row?.value as (ImageSaved & { off?: boolean }) | undefined;
    if (now && !now.auto) return;
    if (found) {
      await put(tx, me, "image", { ...shown(cmd, found), auto: true } satisfies ImageSaved, ai.sealImages(found));
      await tx.insert(platformLog).values({ actorUserId: me.id, actorLabel: me.name, what: `Pictures turned on with the same key, using ${found.model}` });
    } else if (now) {
      await tx.delete(setting).where(eq(setting.key, "image"));
      await tx.insert(platformLog).values({ actorUserId: me.id, actorLabel: me.name, what: "Pictures stopped, because they used the earlier AI key" });
    }
  }

  return {
    read: (userId: string): Promise<SettingsView> =>
      asAdmin(userId, async (tx) => {
        const rows = await tx.select({ key: setting.key, value: setting.value, by: setting.updatedBy, at: setting.updatedAt }).from(setting);
        const saved = <T>(key: string) => { const r = rows.find((x) => x.key === key); return r ? { ...(r.value as T), by: r.by, at: r.at.toISOString() } : null; };
        const sealed = await ai.sealedFor(tx);
        const policy = await loadPolicy(tx);
        const service = saved<AiSaved>("ai");
        const pictures = saved<ImageSaved & { off?: boolean }>("image");
        const drawKey = await ai.imageKey(tx);
        return {
          demo: false, canKeepKeys: Boolean(secret), serverAi, serverImages,
          ai: service && { ...service, broken: !sealed || !ai.open(sealed) },
          images: pictures && !pictures.off ? { ...pictures, broken: !drawKey || !ai.openImages(drawKey) } : null,
          imagesOff: Boolean(pictures?.off),
          partners: PartnerChannel.options.flatMap((c) => saved<PartnerSaved>(partnerKey(c)) ?? []),
          approval: policy.approval, clients: policy.clients,
          log: (await tx.select().from(platformLog).orderBy(desc(platformLog.id)).limit(50)).map((l) => ({ at: l.createdAt.toISOString(), by: l.actorLabel, what: l.what })),
        };
      }),

    /** The request can hold a key, so it is never logged or kept for a repeat. */
    async change(userId: string, input: unknown): Promise<unknown> {
      await asAdmin(userId, async () => null);
      const parsed = SettingsCommand.safeParse(input);
      if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That request isn't valid.");
      const cmd = parsed.data;
      switch (cmd.type) {
        case "ai.models":
          return { models: await listAiModels(await connection(userId, cmd), ai.send).catch(words) };
        case "ai.check": {
          const sealed = await asAdmin(userId, (tx) => ai.sealedFor(tx));
          const config = sealed && ai.open(sealed);
          if (!config) throw new AppError("conflict", "There is no readable key to test. Enter it again.");
          await checkAi(config, ai.send).catch(words);
          return { ok: true };
        }
        case "ai.save": {
          needSecret();
          if (!staysInMalaysia(cmd) && !cmd.acceptAbroad) throw new AppError("invalid", NEEDS_ACCEPT);
          // Tried outside any transaction, and nothing is kept unless it works.
          const config = await checkAi({ ...(await connection(userId, cmd)), model: cmd.model }, ai.send).catch(words) as AiConfig;
          const draws = await findImageModel(config, ai.send);
          await asAdmin(userId, async (tx, me) => {
            await put(tx, me, "ai", shown(cmd, config), ai.seal(config));
            await note(tx, me, cmd);
            await followWithImages(tx, me, cmd, draws ? { ...config, model: draws, shape: undefined } : null);
          });
          return { ok: true };
        }
        case "ai.remove":
          return asAdmin(userId, async (tx, me) => { await tx.delete(setting).where(eq(setting.key, "ai")); await note(tx, me, cmd); await followWithImages(tx, me, { provider: "other" }, null); return { ok: true }; });
        case "image.models":
          return { models: await listImageModels(await connection(userId, cmd, true), ai.send).catch(words) };
        case "image.check": {
          const sealed = await asAdmin(userId, (tx) => ai.imageKey(tx));
          const config = sealed && ai.openImages(sealed);
          if (!config) throw new AppError("conflict", "There is no readable key to test. Enter it again.");
          await checkImages(config, ai.send).catch(words);
          return { ok: true };
        }
        case "image.save": {
          needSecret();
          if (!cmd.acceptAbroad) throw new AppError("invalid", NEEDS_ACCEPT);
          const config: AiConfig = { ...(await connection(userId, cmd, true)), model: cmd.model };
          await checkImages(config, ai.send).catch(words);
          await asAdmin(userId, async (tx, me) => { await put(tx, me, "image", shown(cmd, config) satisfies ImageSaved, ai.sealImages(config)); await note(tx, me, cmd); });
          return { ok: true };
        }
        case "image.remove":
          // Kept as "off", so that the next AI key doesn't quietly turn pictures on again.
          return asAdmin(userId, async (tx, me) => { await put(tx, me, "image", { off: true }, null); await note(tx, me, cmd); return { ok: true }; });
        case "approval.save":
        case "clients.save":
          return asAdmin(userId, async (tx, me) => {
            await (cmd.type === "approval.save" ? put(tx, me, "approval", cmd.rules) : put(tx, me, "clients", cmd.defaults));
            await note(tx, me, cmd);
            return { ok: true };
          });
        case "partner.save": {
          const secretKey = needSecret();
          return asAdmin(userId, async (tx, me) => {
            const [old] = await tx.select({ value: setting.value }).from(setting).where(eq(setting.key, partnerKey(cmd.channel)));
            const before = old?.value as PartnerSaved | undefined;
            // The key can't be read back to seal it with a new ID, and a new app has a new key anyway.
            if (!cmd.key && (!before || before.id !== cmd.id || before.mode !== cmd.mode)) throw new AppError("invalid", "Enter the key that belongs to this ID.");
            const value: PartnerSaved = { channel: cmd.channel, mode: cmd.mode, id: cmd.id, serviceId: cmd.serviceId || undefined, keyEnd: cmd.key ? end(cmd.key) : before!.keyEnd };
            await put(tx, me, partnerKey(cmd.channel), value, cmd.key && seal(secretKey, `platform:partner:${cmd.channel}`, { id: cmd.id, mode: cmd.mode, key: cmd.key }));
            await note(tx, me, cmd);
            return { ok: true };
          });
        }
        case "partner.remove":
          return asAdmin(userId, async (tx, me) => { await tx.delete(setting).where(eq(setting.key, partnerKey(cmd.channel))); await note(tx, me, cmd); return { ok: true }; });
      }
    },
  };
}
