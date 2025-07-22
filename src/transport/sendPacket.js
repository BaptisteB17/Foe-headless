import { buildSignature }                  from '../utils/signature.js';
import { getClientIdentificationHeader }   from '../utils/clientHeader.js';
import { state }                           from '../stateStore.js';
import { log, err }                        from '../logger.js';
import { responseHandler }                 from '../packetHandler.js'; 

export async function sendPacket({ client: game, jar, logStatus = false }, payload) {
    const body       = JSON.stringify(payload);
    const signature  = buildSignature(body);
    const url        = `https://${state.currentWorld}.forgeofempires.com/game/json?h=${state.worldCatalogHash}`;    

    let res;
    try {
        res = await game.post(url, {
            body,
            cookieJar : jar,
            http2     : true,
            headers   : {
                'Content-Type'         : 'application/json',
                'Signature'            : signature,
                'Client-Identification': getClientIdentificationHeader(),
                'Origin'               : `https://${state.currentWorld}.forgeofempires.com`,
                'Referer'              : `https://${state.currentWorld}.forgeofempires.com/game/index?ref=master-page-login`
            }
        });
    } catch (networkErr) {
        err('[NETWORK]', networkErr.message);
        throw networkErr;
    }
    
    if (res.statusCode !== 200) {
        err(`[HTTP ${res.statusCode}]`, res.body);
    }

    const responses = JSON.parse(res.body);

    responses.forEach(rsp => {
        try {
            responseHandler.handleResponse(rsp);
        } catch (err) {
            log('[RESPONSE HANDLER ERROR]', err);
        }
    });
    return responses
}