// 구글 로그인 → drive.appdata 범위의 접근 토큰 받기.
// 웹·PC·아이폰(PWA): Google Identity Services 토큰 모델(google.accounts.oauth2.initTokenClient)
//   https://developers.google.com/identity/oauth2/web/guides/use-token-model (2026-12-01 확인)
// 안드로이드(Capacitor): @capawesome/capacitor-google-sign-in 0.1.x(Capacitor 8, Credential Manager + AuthorizationClient)
//   https://capawesome.io/plugins/google-sign-in/ (2026-12-01 확인) — clientId는 안드로이드에서도 "웹" 클라이언트 ID를 넣는다.
// 클라이언트 ID는 GitHub 변수(VITE_GOOGLE_CLIENT_ID_WEB)에서 빌드 때 들어온다. 없으면 "설정 전".
import { Capacitor } from "@capacitor/core";
import { DRIVE_SCOPE } from "./drive";

export const WEB_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB ?? "";
export const syncConfigured = (): boolean => WEB_CLIENT_ID.trim().length > 0;
export const isNative = (): boolean => Capacitor.isNativePlatform();

export interface Token { accessToken: string; expiresAt: number }

let token: Token | null = null;
export const currentToken = (): Token | null => (token && token.expiresAt - 60_000 > Date.now() ? token : null);
export const forgetToken = (): void => { token = null; };

// ── 웹: GIS 스크립트 ──
interface GisTokenResponse { access_token?: string; expires_in?: number | string; error?: string }
interface GisClient { requestAccessToken: (o?: { prompt?: string }) => void }
type Gis = { accounts: { oauth2: {
  initTokenClient: (c: { client_id: string; scope: string; callback: (r: GisTokenResponse) => void; error_callback?: (e: { type?: string }) => void }) => GisClient;
  revoke: (t: string, done?: () => void) => void;
} } };

let gisLoading: Promise<Gis> | null = null;
function loadGis(): Promise<Gis> {
  const w = window as unknown as { google?: Gis };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  gisLoading ??= new Promise<Gis>((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (w.google ? ok(w.google) : no(new Error("gis")));
    s.onerror = () => { gisLoading = null; no(new Error("gis")); };
    document.head.appendChild(s);
  });
  return gisLoading;
}

/**
 * 토큰 받기. interactive=false면 이미 허락한 사용자에게 창 없이 시도한다(안 되면 null → "다시 연결" 단추).
 * 웹에서 interactive=true는 반드시 단추 누름 안에서 불러야 팝업이 막히지 않는다.
 */
export async function getToken(interactive: boolean): Promise<Token | null> {
  const t = currentToken();
  if (t) return t;
  if (!syncConfigured()) return null;
  if (isNative()) {
    const { GoogleSignIn } = await import("@capawesome/capacitor-google-sign-in");
    await GoogleSignIn.initialize({ clientId: WEB_CLIENT_ID, scopes: [DRIVE_SCOPE] });
    try {
      const r = await GoogleSignIn.signIn();
      if (!r.accessToken) return null;
      token = { accessToken: r.accessToken, expiresAt: Date.now() + 50 * 60_000 }; // 안드로이드는 만료 시간을 주지 않아 50분으로 본다
      return token;
    } catch (e) {
      if (interactive) throw e;
      return null;
    }
  }
  const gis = await loadGis();
  return new Promise<Token | null>((resolve, reject) => {
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: WEB_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (!r.access_token) { interactive ? reject(new Error(r.error ?? "denied")) : resolve(null); return; }
        token = { accessToken: r.access_token, expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
        resolve(token);
      },
      error_callback: (e) => (interactive ? reject(new Error(e.type ?? "popup")) : resolve(null)),
    });
    client.requestAccessToken({ prompt: interactive ? "" : "none" });
  });
}

/** 연결 끊기: 토큰 취소(웹) / 로그아웃(안드로이드) */
export async function disconnect(): Promise<void> {
  const t = token;
  token = null;
  if (!syncConfigured()) return;
  if (isNative()) {
    const { GoogleSignIn } = await import("@capawesome/capacitor-google-sign-in");
    await GoogleSignIn.signOut().catch(() => undefined);
  } else if (t) {
    const gis = await loadGis().catch(() => null);
    gis?.accounts.oauth2.revoke(t.accessToken);
  }
}
