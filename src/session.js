// src/session.js
import got 						from 'got';
import chalk 					from 'chalk';
import { CookieJar } 			from 'tough-cookie';
import { log } 					from './logger.js';
import { state } 				from './stateStore.js';
import { sleep, randomBetween } from './utils/sleep.js';
import { seedMandatoryCookies, seedMetricsUvId, seedUetCookies, seedUrlParameters } from './utils/forgeCookies.js';
import util from 'util';

export async function initSession(cfg) {
	/* ── scaffolding ──────────────────────────────────────────────────── */
	const jar   = new CookieJar();
	// seedMandatoryCookies(jar);
	// seedMetricsUvId(jar);
	// seedUetCookies(jar);
	// seedUrlParameters(jar);
	console.log(
		util.inspect(
			jar.serializeSync().cookies,  // array of raw cookie objects
			{ depth: null, colors: true }
		)
	);
	console.log(jar.getCookieStringSync('https://fr-play.forgeofempires.com'));
	
	const trace = resp => {
		const status =
			resp.statusCode ?? resp.rawResponse?.statusCode;
			log('[STATUS]', status);
		return resp;
	};

	const play = got.extend({
		prefixUrl: 'https://fr-play.forgeofempires.com',
		cookieJar: jar,
		http2: true,
		headers: {
			'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/137 Safari/537.36',
			'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8'
		}
	});

	/* ── 1 · account login ─────────────────────────────────────────────── */
	const login = await play
		.post('api/login', {
			json: { username: cfg.username, password: cfg.password, useRememberMe: false },
			headers: {
				origin:  'https://fr-play.forgeofempires.com',
				referer: 'https://fr-play.forgeofempires.com/'
			}
		})
		.json();

	if (!login.redirectUrl) throw new Error('login response missing redirectUrl');
	await got.get(login.redirectUrl, { cookieJar: jar, http2: true, hooks: { afterResponse: [trace] } });
	log(`[CONNECTION] Successful log-in with account: ${chalk.yellow(cfg.username)}`)

	/* ── 2 · world catalogue ───────────────────────────────────────────── */
	await sleep(randomBetween(0.8, 1.2));
	const worlds = await got
		.post(
			'https://fr0.forgeofempires.com/start/index?action=fetch_worlds_for_login_page',
			{
				cookieJar: jar,
				form: { json: 'null' },
				http2: true,
				headers: {
					origin:  'https://fr0.forgeofempires.com',
					referer: 'https://fr0.forgeofempires.com/page/',
					'x-requested-with': 'XMLHttpRequest'
				}
			}
		)
		.json();

	state.setPlayerInfo(worlds);
	state.setWorldCatalog(worlds.worlds);

	const world = Object.keys(state.player.worlds)[6];
	state.switchWorld(world);

	/* ── 3 · join world host ───────────────────────────────────────────── */
	await sleep(randomBetween(0.8, 1.2));
	const join = await got
		.post(
			'https://fr0.forgeofempires.com/start/index?action=play_now_login',
			{
				cookieJar: jar,
				form: { json: JSON.stringify({ world_id: world }) },
				http2: true,
				headers: {
					origin:  'https://fr0.forgeofempires.com',
					referer: 'https://fr0.forgeofempires.com/page/',
					'x-requested-with': 'XMLHttpRequest',
					'content-type': 'application/x-www-form-urlencoded'
				}
			}
		)
		.json();

	log(`[CONNECTION] Successful connection to world: ${chalk.yellow(world)}`);
	state.loginTimestamp = Date.now();

	/* ── 4 · extract h and salt ────────────────────────────────────────── */
	const html = await got.get(join.login_url, { cookieJar: jar, http2: true }).text();
	const hMatch       = /gatewayUrl:\s*'[^']*?\?h=([^']+)'/.exec(html);
	const scriptMatch = /['"]([^'"]*ForgeHX-[a-f0-9]{8}\.js)['"]/.exec(html);

	if (!hMatch || !scriptMatch) throw new Error('unable to extract h or ForgeHX path');
	
	state.worldCatalogHash = hMatch[1];

	const forgeJs = await got.get(scriptMatch[1], { http2: true }).text();
	const saltMatch = /this\._signatureHash\s*\+\s*["']([A-Za-z0-9+/=]+)["']/.exec(forgeJs);

	if (!saltMatch) throw new Error('signature salt not found');
	state.signatureSalt = saltMatch[1];

	// log(`h=${state.worldCatalogHash}  salt=${state.signatureSalt}`);

	/* ── Get header info ──────────────────────────────────────────────────────────── */
	const versionMatch = /\("Client-Identification",\s*\["version=([\d.]+)",\s*"requiredVersion=([\d.]+)"/.exec(forgeJs);
	if (!versionMatch) throw new Error('Client-Identification header versions not found');

	const platformMatch = /_getPlatformForClientIdentifiaction\s*:\s*function\s*\(\)\s*{\s*return\s*["']([^"']+)["']\s*}/.exec(forgeJs);
	const platformVersionMatch = /_getPlatformVersionForClientIdentification\s*:\s*function\s*\(\)\s*{\s*return\s*["']([^"']+)["']\s*}/.exec(forgeJs);
	if (!platformMatch || !platformVersionMatch) throw new Error('platform info not found');

	// call into state to assign
	state.setHeaderInfo(
		versionMatch[1],        // version
		versionMatch[2],        // requiredVersion
		platformMatch[1],      // platform
		platformVersionMatch[1]    // platformVersion
	);

	const game = got.extend({
		cookieJar: jar,
		http2:      true,
		headers: {
			'accept'         : '*/*',
			'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
			'cache-control'  : 'no-cache',
			'user-agent'     : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36'
		}
	});

	return { play, game, jar, cfg };
}
