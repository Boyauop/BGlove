import express, { Router } from 'express';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import env from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { rateLimit } from './middleware/rateLimit.js';
import { store } from './store.js';
import { getCountry, listCities, listCountries, searchLocations } from './locations.js';
import { isEligible, recommendationFor } from './matching.js';
import { emitRealtime } from './presence.js';
import { profileSuggestions, introductionSuggestions } from './services/profileAssistant.js';
import { analyzeScamRisk } from './services/riskSignals.js';
import { translateText } from './services/translation.js';
import { initiateProviderPayment, createProviderReference } from './services/payment.js';
import { deleteProfileImage, isCloudinaryConfigured, uploadProfileImage } from './services/cloudinary.js';

const router = Router();
const credentials = z.object({ email: z.string().email(), password: z.string().min(8) });
const registration = credentials.extend({ firstName: z.string().trim().min(2).max(40), dateOfBirth: z.string(), country: z.string().length(2), city: z.string().trim().min(2).max(80), relationshipGoal: z.string().min(2), confirmAdult: z.literal(true) });
const profileUpdate = z.object({ bio: z.string().trim().max(600).optional(), displayName: z.string().trim().min(2).max(60).optional(), city: z.string().trim().min(2).max(80).optional(), locationVisibility: z.enum(['exact', 'country', 'hidden']).optional(), relationshipGoal: z.string().min(2).max(80).optional(), relationshipStatus: z.string().max(40).optional(), education: z.string().max(100).optional(), occupation: z.string().max(100).optional(), height: z.string().max(20).optional(), bodyType: z.string().max(40).optional(), children: z.string().max(40).optional(), smoking: z.string().max(40).optional(), drinking: z.string().max(40).optional(), interests: z.array(z.string().trim().min(1).max(40)).max(30).optional(), hobbies: z.array(z.string().trim().min(1).max(40)).max(30).optional(), personality: z.array(z.string().trim().min(1).max(40)).max(20).optional(), values: z.array(z.string().trim().min(1).max(40)).max(20).optional(), languages: z.array(z.string().trim().min(1).max(40)).max(10).optional(), idealPartner: z.string().max(600).optional(), preferredAgeMin: z.number().int().min(18).max(100).optional(), preferredAgeMax: z.number().int().min(18).max(100).optional(), preferredGender: z.string().max(30).optional(), preferredCountries: z.array(z.string().length(2)).max(100).optional(), distance: z.string().max(30).optional() }).strict();
const photoInput = z.object({ url: z.string().url().max(2000), privacy: z.enum(['public', 'private']).default('public') });
const acceptedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const photoUploadBody = express.raw({ type: (req) => acceptedPhotoTypes.has(req.headers['content-type']), limit: '8mb' });
const isValidImage = (buffer, contentType) => {
	if (!Buffer.isBuffer(buffer)) return false;
	if (contentType === 'image/jpeg') return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
	if (contentType === 'image/png') return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
	if (contentType === 'image/webp') return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
	return false;
};
const tokenFor = (user) => jwt.sign({ userId: user.id }, env.jwtSecret, { expiresIn: '7d' }); const responseUser = (user) => store.publicUser(user);
const authRateLimit = rateLimit({ windowMs: 60_000, max: 10, message: 'Too many authentication attempts. Please wait a minute.' });
const interactionRateLimit = rateLimit({ windowMs: 60_000, max: 30 });
const feedbackInput = z.object({ candidateId: z.string().min(1), action: z.enum(['LIKE', 'PASS', 'FAVORITE', 'VIEW', 'MESSAGE', 'MATCH', 'BLOCK', 'REPORT']) });
const matchingConfigInput = z.object({ weights: z.record(z.number().min(0).max(1)).optional(), semanticEnabled: z.boolean().optional() }).strict();
router.get('/health', (_req, res) => res.json({ success: true, service: 'bglove-api', environment: env.nodeEnv }));
router.get('/countries', (_req, res) => res.json({ success: true, data: listCountries() }));
router.get('/locations/countries', (_req, res) => res.json({ success: true, data: listCountries() }));
router.get('/locations/countries/:countryId/cities', (req, res) => { const cities = listCities(req.params.countryId, req.query.q); if (!cities) return res.status(404).json({ success: false, message: 'Country not found.', code: 'NOT_FOUND' }); res.json({ success: true, data: cities }); });
router.get('/locations/countries/:countryId', (req, res) => { const country = getCountry(req.params.countryId); if (!country) return res.status(404).json({ success: false, message: 'Country not found.', code: 'NOT_FOUND' }); res.json({ success: true, data: country }); });
router.get('/locations/search', (req, res) => res.json({ success: true, data: searchLocations(req.query.q) }));
router.get('/interests', (_req, res) => res.json({ success: true, data: store.interestCategories }));
router.post('/auth/register', authRateLimit, async (req, res) => { const parsed = registration.safeParse(req.body); if (!parsed.success) return res.status(400).json({ success: false, message: 'Please complete all required fields and confirm you are 18 or older.', code: 'VALIDATION_ERROR' }); if (!getCountry(parsed.data.country)) return res.status(400).json({ success: false, message: 'Select a valid country.', code: 'INVALID_COUNTRY' }); if (new Date(parsed.data.dateOfBirth) > new Date(new Date().setFullYear(new Date().getFullYear() - 18))) return res.status(400).json({ success: false, message: 'BGLove is for adults aged 18 and over.', code: 'AGE_REQUIREMENT' }); if (store.getUserByEmail(parsed.data.email)) return res.status(409).json({ success: false, message: 'An account with this email already exists.', code: 'EMAIL_EXISTS' }); const user = await store.createUser(parsed.data); res.status(201).json({ success: true, data: { user: responseUser(user), token: tokenFor(user) } }); });
router.post('/auth/login', authRateLimit, async (req, res) => { const parsed = credentials.safeParse(req.body); if (!parsed.success) return res.status(400).json({ success: false, message: 'Enter a valid email and password.', code: 'VALIDATION_ERROR' }); const user = store.getUserByEmail(parsed.data.email); if (!user || !(await store.verifyPassword(user, parsed.data.password))) return res.status(401).json({ success: false, message: 'Email or password is incorrect.', code: 'INVALID_CREDENTIALS' }); if (user.suspendedAt) return res.status(403).json({ success: false, message: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }); res.json({ success: true, data: { user: responseUser(user), token: tokenFor(user) } }); });
router.post('/auth/forgot-password', authRateLimit, (req, res) => {
	const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Enter a valid email.', code: 'VALIDATION_ERROR' });
	const user = store.getUserByEmail(parsed.data.email);
	if (user) {
		const token = randomUUID();
		store.passwordResetTokens.set(token, { userId: user.id, expiresAt: Date.now() + 60 * 60 * 1000 });
		store.addNotification(user.id, 'security', 'A password reset was requested for your account.');
	}
	res.json({ success: true, message: 'If the account exists, password reset instructions have been prepared.' });
});
router.post('/auth/reset-password', authRateLimit, async (req, res) => {
	const parsed = z.object({ token: z.string().min(1), password: z.string().min(8).max(128) }).safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Reset token and a secure password are required.', code: 'VALIDATION_ERROR' });
	const reset = store.passwordResetTokens.get(parsed.data.token);
	if (!reset || reset.expiresAt < Date.now()) {
		store.passwordResetTokens.delete(parsed.data.token);
		return res.status(400).json({ success: false, message: 'The reset token is invalid or expired.', code: 'INVALID_RESET_TOKEN' });
	}
	const user = store.users.get(reset.userId);
	if (!user) return res.status(400).json({ success: false, message: 'The reset token is invalid.', code: 'INVALID_RESET_TOKEN' });
	user.passwordHash = await bcrypt.hash(parsed.data.password, 12);
	store.passwordResetTokens.delete(parsed.data.token);
	store.addNotification(user.id, 'security', 'Your password was changed.');
	res.json({ success: true, message: 'Password updated successfully.' });
});
router.get('/me', requireAuth, (req, res) => res.json({ success: true, data: { ...responseUser(req.user), role: req.user.role } }));
router.patch('/me', requireAuth, (req, res) => { const parsed = profileUpdate.safeParse(req.body); if (!parsed.success) return res.status(400).json({ success: false, message: 'Profile changes are invalid.', code: 'VALIDATION_ERROR' }); Object.assign(req.user, parsed.data); res.json({ success: true, data: responseUser(req.user) }); });
router.post('/me/photos/upload', requireAuth, photoUploadBody, async (req, res) => {
	const contentType = req.headers['content-type'];
	if (!acceptedPhotoTypes.has(contentType) || !isValidImage(req.body, contentType)) {
		return res.status(400).json({ success: false, message: 'Choose a valid JPEG, PNG, or WebP image.', code: 'INVALID_IMAGE' });
	}
	if ((req.user.photos || []).length >= 6) {
		return res.status(400).json({ success: false, message: 'You can add up to 6 profile photos.', code: 'PHOTO_LIMIT_REACHED' });
	}
	if (!isCloudinaryConfigured()) {
		return res.status(503).json({ success: false, message: 'Photo uploads are not available yet. Cloudinary storage must be configured by the site owner.', code: 'PHOTO_STORAGE_UNAVAILABLE' });
	}
	try {
		const uploaded = await uploadProfileImage(req.user.id, req.body, contentType);
		const photo = {
			id: randomUUID(),
			url: uploaded.url,
			publicId: uploaded.publicId,
			privacy: 'public',
			position: req.user.photos.length,
			isPrimary: req.user.photos.length === 0,
			createdAt: new Date().toISOString()
		};
		req.user.photos.push(photo);
		return res.status(201).json({ success: true, data: responseUser(req.user) });
	} catch (error) {
		console.error('Profile photo upload failed:', error);
		return res.status(502).json({ success: false, message: 'The photo could not be uploaded. Please try again.', code: 'PHOTO_UPLOAD_FAILED' });
	}
});
router.post('/me/photos', requireAuth, (req, res) => { const parsed = photoInput.safeParse(req.body); if (!parsed.success) return res.status(400).json({ success: false, message: 'Photo URL is invalid.', code: 'VALIDATION_ERROR' }); const photo = { id: randomUUID(), ...parsed.data, position: req.user.photos.length, isPrimary: req.user.photos.length === 0, createdAt: new Date().toISOString() }; req.user.photos.push(photo); res.status(201).json({ success: true, data: responseUser(req.user) }); });
router.delete('/me/photos/:id', requireAuth, async (req, res) => {
	const photo = req.user.photos.find((item) => item.id === req.params.id);
	if (!photo) return res.status(404).json({ success: false, message: 'Photo not found.', code: 'NOT_FOUND' });
	if (photo.publicId) {
		try {
			await deleteProfileImage(photo.publicId);
		} catch (error) {
			console.error('Profile photo deletion failed:', error);
			return res.status(error.status || 502).json({ success: false, message: 'The photo could not be deleted. Please try again.', code: 'PHOTO_DELETE_FAILED' });
		}
	}
	req.user.photos = req.user.photos.filter((item) => item.id !== req.params.id);
	req.user.photos.forEach((item, index) => { item.position = index; item.isPrimary = index === 0; });
	return res.json({ success: true, data: responseUser(req.user) });
});
router.get('/profiles/:id', requireAuth, (req, res) => { const profile = store.getPublicProfile(req.params.id, req.user); if (!profile) return res.status(404).json({ success: false, message: 'Profile not found.', code: 'NOT_FOUND' }); res.json({ success: true, data: profile }); });
router.post('/verification/request', requireAuth, (req, res) => {
	const parsed = z.object({ method: z.enum(['email', 'phone', 'identity-selfie']), consent: z.literal(true) }).safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Verification consent is required.', code: 'VALIDATION_ERROR' });
	const request = { id: randomUUID(), userId: req.user.id, method: parsed.data.method, status: 'PENDING', createdAt: new Date().toISOString() };
	store.verificationRequests.set(request.id, request);
	store.auditLog.push({ id: randomUUID(), action: 'verification.requested', actorId: req.user.id, createdAt: request.createdAt });
	res.status(201).json({ success: true, data: { id: request.id, method: request.method, status: request.status } });
});
router.get('/profiles', requireAuth, (req, res) => res.json({ success: true, data: store.getDiscovery(req.user.id, req.query), meta: { page: 1, pageSize: 20 } }));
router.get('/ai/recommendations', requireAuth, (req, res) => {
	const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
	const filters = { country: req.query.country, city: req.query.city, goal: req.query.goal, language: req.query.language, minAge: req.query.ageMin, maxAge: req.query.ageMax, online: req.query.online, verified: req.query.verified, hasPhotos: req.query.hasPhotos };
	const feedback = new Set(store.recommendationFeedback.filter((item) => item.userId === req.user.id && ['PASS', 'BLOCK', 'REPORT'].includes(item.action)).map((item) => item.candidateId));
	const candidates = [...store.users.values()].filter((candidate) => !feedback.has(candidate.id)).filter((candidate) => !store.blocks.get(`${req.user.id}:${candidate.id}`) && !store.blocks.get(`${candidate.id}:${req.user.id}`)).filter((candidate) => isEligible(req.user, candidate, filters));
	const recommendations = candidates.map((candidate) => recommendationFor(req.user, candidate, store.matchingConfig, store.recommendationFeedback)).sort((left, right) => right.compatibilityScore - left.compatibilityScore);
	const start = (page - 1) * limit;
	res.json({ success: true, data: recommendations.slice(start, start + limit).map((item) => ({ ...item, profile: store.publicUser(store.users.get(item.userId), req.user) })), meta: { page, limit, total: recommendations.length, weights: store.matchingConfig.weights } });
});
router.get('/ai/config', requireAuth, (req, res) => res.json({ success: true, data: store.matchingConfig }));
router.patch('/ai/config', requireAuth, (req, res) => { if (req.user.role !== 'ADMIN') return res.status(403).json({ success: false, message: 'Administrator access required.', code: 'FORBIDDEN' }); const parsed = matchingConfigInput.safeParse(req.body); if (!parsed.success) return res.status(400).json({ success: false, message: 'Matching configuration is invalid.', code: 'VALIDATION_ERROR' }); if (parsed.data.weights) { const weights = { ...store.matchingConfig.weights, ...parsed.data.weights }; const total = Object.values(weights).reduce((sum, value) => sum + value, 0); if (!total) return res.status(400).json({ success: false, message: 'At least one matching weight is required.', code: 'VALIDATION_ERROR' }); store.matchingConfig.weights = Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, value / total])); } if (parsed.data.semanticEnabled !== undefined) store.matchingConfig.semanticEnabled = parsed.data.semanticEnabled; res.json({ success: true, data: store.matchingConfig }); });
router.post('/ai/feedback', requireAuth, interactionRateLimit, (req, res) => {
	const parsed = feedbackInput.safeParse(req.body);
	if (!parsed.success || !store.users.has(parsed.data.candidateId) || parsed.data.candidateId === req.user.id) return res.status(400).json({ success: false, message: 'Recommendation feedback is invalid.', code: 'VALIDATION_ERROR' });
	const candidate = store.users.get(parsed.data.candidateId);
	const feedback = { id: randomUUID(), userId: req.user.id, ...parsed.data, candidateProfile: { interests: candidate.interests || [], languages: candidate.languages || [], relationshipGoal: candidate.relationshipGoal }, createdAt: new Date().toISOString() };
	store.recommendationFeedback.push(feedback);
	res.status(201).json({ success: true, data: { recorded: true } });
});
router.get('/ai/profile-suggestions', requireAuth, (req, res) => {
	res.json({ success: true, data: { suggestions: profileSuggestions(req.user), scamRisk: analyzeScamRisk(req.user) } });
});
router.post('/ai/introduction', requireAuth, (req, res) => {
	const parsed = z.object({ candidateId: z.string().min(1) }).safeParse(req.body);
	const candidate = parsed.success ? store.users.get(parsed.data.candidateId) : null;
	if (!candidate) return res.status(404).json({ success: false, message: 'Profile not found.', code: 'NOT_FOUND' });
	res.json({ success: true, data: { suggestions: introductionSuggestions(req.user, candidate) } });
});
router.post('/ai/translate', requireAuth, async (req, res) => {
	const parsed = z.object({ text: z.string().trim().min(1).max(4000), targetLanguage: z.string().trim().min(2).max(20) }).safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Translation request is invalid.', code: 'VALIDATION_ERROR' });
	try {
		const result = await translateText(parsed.data.text, parsed.data.targetLanguage);
		res.json({ success: true, data: result });
	} catch (err) {
		res.status(502).json({ success: false, message: err.message, code: 'TRANSLATION_PROVIDER_ERROR' });
	}
});
router.post('/likes', requireAuth, interactionRateLimit, (req, res) => {
	const target = store.users.get(req.body.userId);
	if (!target || target.id === req.user.id) return res.status(404).json({ success: false, message: 'Profile not found.', code: 'NOT_FOUND' });
	if (store.blocks.get(`${req.user.id}:${target.id}`) || store.blocks.get(`${target.id}:${req.user.id}`)) return res.status(403).json({ success: false, message: 'This profile is blocked.', code: 'BLOCKED' });
	if (store.likes.has(`${req.user.id}:${target.id}`)) return res.status(409).json({ success: false, message: 'You already liked this profile.', code: 'DUPLICATE_LIKE' });
	store.likes.set(`${req.user.id}:${target.id}`, { from: req.user.id, to: target.id, createdAt: new Date().toISOString() });
	const mutual = store.likes.has(`${target.id}:${req.user.id}`);
	if (mutual) {
		const [firstId, secondId] = [req.user.id, target.id].sort();
		const matchId = `${firstId}:${secondId}`;
		if (!store.matches.has(matchId)) {
			const match = { id: matchId, userIds: [firstId, secondId], createdAt: new Date().toISOString(), status: 'active' };
			store.matches.set(matchId, match);
			store.conversations.set(matchId, { id: matchId, userIds: [firstId, secondId], createdAt: new Date().toISOString() });
			store.messages.set(matchId, []);
			store.addNotification(req.user.id, 'match', `You matched with ${target.firstName}.`);
			store.addNotification(target.id, 'match', `You matched with ${req.user.firstName}.`);
		}
	}
	res.status(201).json({ success: true, data: { liked: true, matched: mutual } });
});
router.get('/matches', requireAuth, (req, res) => { const data = [...store.matches.values()].filter((match) => match.userIds.includes(req.user.id)).map((match) => ({ ...match, users: match.userIds.filter((id) => id !== req.user.id).map((id) => responseUser(store.users.get(id))) })); res.json({ success: true, data }); });
router.get('/notifications', requireAuth, (req, res) => res.json({ success: true, data: store.notifications.get(req.user.id) || [] }));
router.patch('/notifications/read', requireAuth, (req, res) => {
	for (const item of store.notifications.get(req.user.id) || []) item.read = true;
	res.json({ success: true, data: store.notifications.get(req.user.id) || [] });
});

const blockInput = z.object({ userId: z.string().min(1) }).strict();
router.post('/blocks', requireAuth, (req, res) => {
	const parsed = blockInput.safeParse(req.body);
	const target = parsed.success ? store.users.get(parsed.data.userId) : null;
	if (!target || target.id === req.user.id) return res.status(400).json({ success: false, message: 'Valid profile required.', code: 'VALIDATION_ERROR' });
	store.blocks.set(`${req.user.id}:${target.id}`, { blockerId: req.user.id, blockedId: target.id, createdAt: new Date().toISOString() });
	store.addNotification(req.user.id, 'security', `You blocked ${target.firstName}.`);
	res.status(201).json({ success: true, data: { blocked: true } });
});
router.delete('/blocks/:userId', requireAuth, (req, res) => {
	store.blocks.delete(`${req.user.id}:${req.params.userId}`);
	res.json({ success: true, data: { blocked: false } });
});

const reportInput = z.object({ userId: z.string().min(1), category: z.enum(['spam', 'harassment', 'inappropriate-content', 'impersonation', 'scam', 'other']), details: z.string().trim().max(1000).optional() }).strict();
router.post('/reports', requireAuth, interactionRateLimit, (req, res) => {
	const parsed = reportInput.safeParse(req.body);
	const target = parsed.success ? store.users.get(parsed.data.userId) : null;
	if (!target || target.id === req.user.id) return res.status(400).json({ success: false, message: 'Valid profile and report category required.', code: 'VALIDATION_ERROR' });
	const report = { id: randomUUID(), reporterId: req.user.id, subjectId: target.id, ...parsed.data, status: 'OPEN', createdAt: new Date().toISOString() };
	store.reports.set(report.id, report);
	res.status(201).json({ success: true, data: { reported: true } });
});

router.get('/conversations', requireAuth, (req, res) => {
	const data = [...store.conversations.values()].filter((conversation) => conversation.userIds.includes(req.user.id)).map((conversation) => {
		const otherId = conversation.userIds.find((id) => id !== req.user.id);
		const list = store.messages.get(conversation.id) || [];
		return { id: conversation.id, user: responseUser(store.users.get(otherId)), lastMessage: list.at(-1) || null, unreadCount: list.filter((message) => message.senderId !== req.user.id && !message.readAt).length };
	});
	res.json({ success: true, data });
});
router.get('/calls/history', requireAuth, (req, res) => {
	const data = [...store.callHistory.values()].filter((call) => call.callerId === req.user.id || call.recipientId === req.user.id);
	res.json({ success: true, data });
});

const messageInput = z.object({ conversationId: z.string().min(1).optional(), recipientId: z.string().min(1).optional(), body: z.string().trim().min(1).max(1500000), kind: z.enum(['text', 'image', 'voice']).default('text') }).strict();
router.get('/messages', requireAuth, (req, res) => {
	const conversationId = req.query.conversationId;
	const conversation = conversationId ? store.conversations.get(conversationId) : null;
	if (!conversation || !conversation.userIds.includes(req.user.id)) return res.status(404).json({ success: false, message: 'Conversation not found.', code: 'NOT_FOUND' });
	res.json({ success: true, data: store.messages.get(conversationId) || [] });
});
router.post('/messages', requireAuth, interactionRateLimit, (req, res) => {
	const parsed = messageInput.safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Message is invalid.', code: 'VALIDATION_ERROR' });
	let conversationId = parsed.data.conversationId;
	if (!conversationId && parsed.data.recipientId) {
		const [firstId, secondId] = [req.user.id, parsed.data.recipientId].sort();
		conversationId = `${firstId}:${secondId}`;
	}
	const conversation = store.conversations.get(conversationId);
	if (!conversation || !conversation.userIds.includes(req.user.id)) return res.status(403).json({ success: false, message: 'Messaging is only available in an authorized conversation.', code: 'FORBIDDEN' });
	const recipientId = conversation.userIds.find((id) => id !== req.user.id);
	if (store.blocks.get(`${recipientId}:${req.user.id}`) || store.blocks.get(`${req.user.id}:${recipientId}`)) return res.status(403).json({ success: false, message: 'Messaging is unavailable for blocked users.', code: 'BLOCKED' });
	const message = { id: randomUUID(), conversationId, senderId: req.user.id, recipientId, body: parsed.data.body, kind: parsed.data.kind, createdAt: new Date().toISOString(), deliveredAt: new Date().toISOString(), readAt: null };
	const list = store.messages.get(conversationId) || [];
	list.push(message);
	store.messages.set(conversationId, list);
	store.addNotification(recipientId, 'message', `${req.user.firstName} sent you a message.`);
	emitRealtime(recipientId, 'message:new', message);
	res.status(201).json({ success: true, data: message });
});
router.patch('/messages/read', requireAuth, (req, res) => {
	const conversation = store.conversations.get(req.body.conversationId);
	if (!conversation || !conversation.userIds.includes(req.user.id)) return res.status(404).json({ success: false, message: 'Conversation not found.', code: 'NOT_FOUND' });
	const now = new Date().toISOString();
	for (const message of store.messages.get(conversation.id) || []) if (message.senderId !== req.user.id && !message.readAt) message.readAt = now;
	res.json({ success: true, data: { read: true } });
});

const settingsInput = z.object({ showLive: z.boolean().optional(), showLastActive: z.boolean().optional(), readReceipts: z.boolean().optional(), matchNotifications: z.boolean().optional(), messageNotifications: z.boolean().optional(), locale: z.enum(['en', 'am', 'fr', 'de', 'sw']).optional(), translationEnabled: z.boolean().optional(), reducedMotion: z.boolean().optional() }).strict();
router.get('/settings', requireAuth, (req, res) => res.json({ success: true, data: store.settings.get(req.user.id) || { showLive: true, showLastActive: true, readReceipts: true, matchNotifications: true, messageNotifications: true, locale: 'en', translationEnabled: false, reducedMotion: false } }));
router.patch('/settings', requireAuth, (req, res) => {
	const parsed = settingsInput.safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Settings are invalid.', code: 'VALIDATION_ERROR' });
	const current = store.settings.get(req.user.id) || { showLive: true, showLastActive: true, readReceipts: true, matchNotifications: true, messageNotifications: true, locale: 'en', translationEnabled: false, reducedMotion: false };
	const updated = { ...current, ...parsed.data };
	store.settings.set(req.user.id, updated);
	res.json({ success: true, data: updated });
});
router.delete('/me', requireAuth, (req, res) => {
	const userId = req.user.id;
	store.users.delete(userId);
	store.notifications.delete(userId);
	store.settings.delete(userId);
	for (const [key, like] of store.likes) if (like.from === userId || like.to === userId) store.likes.delete(key);
	for (const [key, match] of store.matches) if (match.userIds.includes(userId)) store.matches.delete(key);
	for (const [key, conversation] of store.conversations) if (conversation.userIds.includes(userId)) store.conversations.delete(key);
	for (const [key, list] of store.messages) if (key.includes(userId)) store.messages.delete(key);
	res.json({ success: true, data: { deleted: true } });
});

const requireAdmin = (req, res, next) => {
	if (req.user.role !== 'ADMIN') return res.status(403).json({ success: false, message: 'Administrator access required.', code: 'FORBIDDEN' });
	next();
};

router.get('/subscription/plans', (_req, res) => res.json({
	success: true,
	data: [
		{ id: 'free', name: 'Free', price: 0, currency: 'USD', period: 'forever', features: ['Basic discovery', 'Mutual matches', 'Text messaging'] },
		{ id: 'premium', name: 'Premium', price: env.subscriptionPrice, currency: 'USD', period: 'month', features: ['Advanced filters', 'Advanced matchmaking', 'Enhanced profile visibility'] }
	]
}));
router.get('/subscription', requireAuth, (req, res) => {
	const subscription = store.subscriptions.get(req.user.id) || { status: 'TRIAL', trialEnd: new Date(Date.now() + env.trialDays * 86400000).toISOString(), planId: 'free' };
	res.json({ success: true, data: subscription });
});

const paymentInput = z.object({
	provider: z.enum(['paypal', 'telebirr', 'card', 'bank-transfer']),
	planId: z.enum(['premium']),
	amount: z.number().positive().max(100000),
	currency: z.string().length(3),
	proofUrl: z.string().url().max(2000).optional()
}).strict();
router.post('/payments/initiate', requireAuth, async (req, res) => {
	const parsed = paymentInput.safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Payment details are invalid.', code: 'VALIDATION_ERROR' });
	const id = randomUUID();
	if (parsed.data.provider === 'bank-transfer') {
		const providerReference = createProviderReference('BANK');
		const payment = { id, userId: req.user.id, provider: 'bank-transfer', planId: parsed.data.planId, amount: parsed.data.amount, currency: parsed.data.currency, status: 'PENDING', providerReference, proofUrl: parsed.data.proofUrl || null, createdAt: new Date().toISOString() };
		store.payments.set(id, payment);
		store.auditLog.push({ id: randomUUID(), action: 'payment.bank-transfer.requested', actorId: req.user.id, paymentId: id, createdAt: payment.createdAt });
		return res.status(201).json({ success: true, data: payment });
	}
	try {
		const providerResult = await initiateProviderPayment(parsed.data.provider, parsed.data, env);
		const payment = { id, userId: req.user.id, provider: parsed.data.provider, planId: parsed.data.planId, amount: parsed.data.amount, currency: parsed.data.currency, status: providerResult.status, providerReference: providerResult.providerReference || null, instructions: providerResult.instructions || null, configured: providerResult.configured, createdAt: new Date().toISOString() };
		store.payments.set(id, payment);
		res.status(providerResult.configured ? 201 : 503).json({ success: providerResult.configured, data: providerResult.configured ? payment : undefined, message: providerResult.configured ? undefined : 'Payment provider is not configured.', code: providerResult.configured ? undefined : 'PROVIDER_NOT_CONFIGURED' });
	} catch (err) {
		res.status(400).json({ success: false, message: err.message, code: 'PAYMENT_ERROR' });
	}
});
router.get('/payments', requireAuth, (req, res) => res.json({ success: true, data: [...store.payments.values()].filter((payment) => payment.userId === req.user.id) }));

router.post('/support', requireAuth, (req, res) => {
	const parsed = z.object({ category: z.enum(['account', 'payment', 'safety', 'technical', 'other']), message: z.string().trim().min(10).max(2000) }).safeParse(req.body);
	if (!parsed.success) return res.status(400).json({ success: false, message: 'Support details are invalid.', code: 'VALIDATION_ERROR' });
	const request = { id: randomUUID(), userId: req.user.id, ...parsed.data, status: 'OPEN', createdAt: new Date().toISOString() };
	store.supportRequests.set(request.id, request);
	res.status(201).json({ success: true, data: request });
});
router.get('/support/contact', (_req, res) => res.json({ success: true, data: { phone: env.supportPhone, whatsappUrl: `https://wa.me/${env.supportPhone.replace(/[^0-9]/g, '')}` } }));

router.get('/admin/statistics', requireAuth, requireAdmin, (_req, res) => res.json({
	success: true,
	data: {
		users: store.users.size,
		matches: store.matches.size,
		openReports: [...store.reports.values()].filter((report) => report.status === 'OPEN').length,
		pendingPayments: [...store.payments.values()].filter((payment) => payment.status === 'PENDING').length,
		pendingVerifications: [...store.verificationRequests.values()].filter((request) => request.status === 'PENDING').length,
		openSupport: [...store.supportRequests.values()].filter((request) => request.status === 'OPEN').length
	}
}));
router.get('/admin/reports', requireAuth, requireAdmin, (_req, res) => res.json({ success: true, data: [...store.reports.values()] }));
router.get('/admin/payments', requireAuth, requireAdmin, (_req, res) => res.json({ success: true, data: [...store.payments.values()] }));
router.patch('/admin/payments/:id', requireAuth, requireAdmin, (req, res) => {
	const parsed = z.object({ status: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body);
	const payment = store.payments.get(req.params.id);
	if (!parsed.success || !payment) return res.status(400).json({ success: false, message: 'Valid payment and status required.', code: 'VALIDATION_ERROR' });
	payment.status = parsed.data.status;
	payment.reviewedBy = req.user.id;
	payment.reviewedAt = new Date().toISOString();
	if (parsed.data.status === 'APPROVED') {
		store.subscriptions.set(payment.userId, { status: 'ACTIVE', planId: payment.planId, provider: payment.provider, activatedBy: 'server-verification', createdAt: payment.reviewedAt });
		store.addNotification(payment.userId, 'subscription', 'Your premium subscription payment was approved.');
	}
	store.auditLog.push({ id: randomUUID(), action: `payment.${parsed.data.status.toLowerCase()}`, actorId: req.user.id, paymentId: payment.id, createdAt: payment.reviewedAt });
	res.json({ success: true, data: payment });
});
router.patch('/admin/users/:id/status', requireAuth, requireAdmin, (req, res) => {
	const parsed = z.object({ suspended: z.boolean() }).safeParse(req.body);
	const user = store.users.get(req.params.id);
	if (!parsed.success || !user) return res.status(400).json({ success: false, message: 'Valid user and status required.', code: 'VALIDATION_ERROR' });
	user.suspendedAt = parsed.data.suspended ? new Date().toISOString() : null;
	store.auditLog.push({ id: randomUUID(), action: parsed.data.suspended ? 'user.suspended' : 'user.reactivated', actorId: req.user.id, subjectId: user.id, createdAt: new Date().toISOString() });
	res.json({ success: true, data: store.publicUser(user) });
});
router.patch('/admin/verification/:id', requireAuth, requireAdmin, (req, res) => {
	const parsed = z.object({ status: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body);
	const verification = store.verificationRequests.get(req.params.id);
	if (!parsed.success || !verification) return res.status(400).json({ success: false, message: 'Valid verification request required.', code: 'VALIDATION_ERROR' });
	verification.status = parsed.data.status;
	verification.reviewedBy = req.user.id;
	verification.reviewedAt = new Date().toISOString();
	const user = store.users.get(verification.userId);
	if (user && parsed.data.status === 'APPROVED') user.verified = true;
	store.auditLog.push({ id: randomUUID(), action: `verification.${parsed.data.status.toLowerCase()}`, actorId: req.user.id, subjectId: verification.userId, createdAt: verification.reviewedAt });
	res.json({ success: true, data: verification });
});
router.get('/admin/support', requireAuth, requireAdmin, (_req, res) => res.json({ success: true, data: [...store.supportRequests.values()] }));
router.get('/admin/audit', requireAuth, requireAdmin, (_req, res) => res.json({ success: true, data: store.auditLog.slice(-200).reverse() }));
export default router;