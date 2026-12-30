import OAuthProvider, { AuthorizationError, CimdFetchError } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeServer } from "./index.mjs";
import { handleDirectUpload, UPLOAD_PATH } from "./direct-upload.mjs";
import { canAccessMcp, authorizeApiToken, validateServerRequest } from "./authorization.mjs";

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
const handleMcp = (req, env) => createMcpHandler(()=>makeServer(env)).fetch(req);
const apiHandler={
  async fetch(req,env,ctx) {
    if (!await canAccessMcp(ctx, env)) return new Response("Reauthentication required",{status:401,headers:{"WWW-Authenticate":'Bearer error="invalid_token", scope="mcp:access"'}});
    return handleMcp(req, env);
  }
};
export default {
  async fetch(req, env, ctx) {
    const { base, response } = validateServerRequest(req, env);
    if (response) return response;
    if (new URL(req.url).pathname === UPLOAD_PATH) return handleDirectUpload(req, env);
    const apiAuth = await authorizeApiToken(req, env);
    if (apiAuth === true) return handleMcp(req, env);
    if (apiAuth !== null) return apiAuth;
    return new OAuthProvider({
  apiRoute:"/mcp",
  apiHandler,
  defaultHandler,
  authorizeEndpoint:"/authorize",
  tokenEndpoint:"/oauth/token",
  clientRegistrationEndpoint:"/register",
  scopesSupported:["mcp:access","offline_access"],
  requiredScopes:["mcp:access"],
  resourceMetadata:{resource:base+"/mcp",authorization_servers:[base]},
  clientIdMetadataDocumentEnabled:false
    }).fetch(req, env, ctx);
  }
};
