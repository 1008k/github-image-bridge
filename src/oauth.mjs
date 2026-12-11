import OAuthProvider, { AuthorizationError, CimdFetchError } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeServer } from "./index.mjs";
import { canAccessMcp, validAccessSecret, serverOrigin } from "./authorization.mjs";

import { consentHandler, consentLanguage, messages } from "./consent.mjs";

const oauthError = (error, lang = "en") => {
  if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
  if (error instanceof AuthorizationError || error instanceof CimdFetchError) return new Response(messages[lang].error, {status:400, headers:{"cache-control":"no-store"}});
  throw error;
};
const defaultHandler = {
  async fetch(req, env) {
    try {
      return await consentHandler.fetch(req, env);
    } catch (error) {
      return oauthError(error, consentLanguage(req));
    }
  }
};
const apiHandler={
  async fetch(req,env,ctx) {
    if (!await canAccessMcp(ctx, env)) return new Response("Reauthentication required",{status:401,headers:{"WWW-Authenticate":'Bearer error="invalid_token"'}});
    const authenticated={...env,MCP_CAN_WRITE:ctx.auth.scope.includes("mcp:write")};
    return createMcpHandler(()=>makeServer(authenticated)).fetch(req);
  }
};
export default {
  fetch(req, env, ctx) {
    const base = serverOrigin(env);
    if (!base || !validAccessSecret(env.MCP_ACCESS_SECRET) || !env.GITHUB_ALLOWED_OWNERS?.trim() || !/^github_pat_[^\s]+$/.test(env.GITHUB_TOKEN ?? "") || !env.AUTH_RATE_LIMIT) return new Response("Server configuration is incomplete", {status:503});
    if (new URL(req.url).origin !== base) return new Response("Invalid server URL", {status:400});
    return new OAuthProvider({
  apiRoute:"/mcp",
  apiHandler,
  defaultHandler,
  authorizeEndpoint:"/authorize",
  tokenEndpoint:"/oauth/token",
  clientRegistrationEndpoint:"/register",
  scopesSupported:["mcp:read","mcp:write","offline_access"],
  requiredScopes:["mcp:read"],
  resourceMetadata:{resource:base+"/mcp",authorization_servers:[base]},
  clientIdMetadataDocumentEnabled:false
    }).fetch(req, env, ctx);
  }
};
