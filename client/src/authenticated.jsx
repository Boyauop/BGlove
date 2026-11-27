import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { request } from './api.js';
import { PresenceLabel, usePresence } from './presence.jsx';
import { io } from 'socket.io-client';

const navItems = [['⌂', 'Home', '/app/home'], ['◎', 'Discover', '/discover'], ['♡', 'Matches', '/matches'], ['▣', 'Messages', '/messages'], ['♧', 'Notifications', '/notifications'], ['✦', 'AI Matchmaker', '/ai-matchmaker'], ['◫', 'Calendar', '/calendar'], ['◉', 'My Profile', '/profile'], ['♢', 'Safety Center', '/safety'], ['◇', 'Subscription', '/subscription'], ['⚙', 'Settings', '/settings']];

function PlatformShell({ children }) { const navigate = useNavigate(); const location = useLocation(); const presence = usePresence(); const [user, setUser] = useState(null); useEffect(() => { request('/me').then(({ data }) => setUser(data)).catch(() => {}); }, []); const visibleNav = user?.role === 'ADMIN' ? [...navItems, ['★', 'Administration', '/admin']] : navItems; return <div className="app-platform"><aside className="app-sidebar"><Link to="/app/home" className="brand"><span>BG<b>Love</b></span></Link><p className="side-label">Your BGLove</p><nav>{visibleNav.map(([icon, label, path]) => <Link key={path} className={location.pathname === path ? 'active' : ''} to={path}><span>{icon}</span>{label}</Link>)}</nav><div className="side-user"><div className="mini-avatar">{user?.firstName?.[0] || 'B'}</div><div><strong>{user?.firstName || 'BGLove member'}</strong><PresenceLabel userId={user?.id} presence={presence} /></div><button aria-label="Log out" onClick={() => { localStorage.removeItem('bglove_token'); navigate('/'); }}>↪</button></div></aside><main className="app-content">{children}</main></div>; }

function PageHeader({ eyebrow, title, text, action }) { return <div className="dashboard-top"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{text && <p>{text}</p>}</div>{action}</div>; }
function Avatar({ name }) { return <div className="mini-avatar">{name?.[0] || '?'}</div>; }
function MemberCard({ profile, presence, onLike }) { return <article className="profile-card"><div className={`profile-image ${(profile.country || 'XX').toLowerCase()}`}><span>{profile.firstName?.[0] || '?'}</span><i>{profile.country || 'XX'}</i></div><div className="profile-content"><div className="profile-heading"><div><h3>{profile.firstName}, {profile.age}</h3><p>{profile.city}, {profile.country}</p><PresenceLabel userId={profile.id} presence={presence} /></div><span className="compatibility">Good fit</span></div><p>{profile.bio || 'This member is building their story on BGLove.'}</p><div className="tags">{(profile.interests || []).map((interest) => <span key={interest}>{interest}</span>)}</div><div className="card-actions"><Link className="button secondary" to={`/profile/${profile.id}`}>View profile</Link><button className="button primary" onClick={() => onLike(profile.id)}>Like</button></div></div></article>; }

function HomePanel() { const [user, setUser] = useState(null); const [profiles, setProfiles] = useState([]); const presence = usePresence(); useEffect(() => { Promise.all([request('/me'), request('/profiles')]).then(([me, members]) => { setUser(me.data); setProfiles(members.data.slice(0, 4)); }).catch(() => {}); }, []); if (!user) return <div className="platform-loading">Loading your BGLove experience...</div>; return <><PageHeader eyebrow="Your BGLove / October 1" title={<>Welcome back, {user.firstName} <span className="heart">♥</span></>} text="Your next meaningful connection could be anywhere in the world." action={<Link className="button button-gradient" to="/discover">Discover matches →</Link>} /><section className="dashboard-banner"><div><span className="eyebrow light">Your world, expanded</span><h2>Make room for a connection that travels.</h2><Link className="button button-light" to="/discover">Explore connections</Link></div><div className="banner-orbit">◎</div></section><div className="stats-row"><div><span>Profile completion</span><strong>{user.profileCompletion}%</strong><small><Link to="/profile">Complete your profile →</Link></small></div><div><span>New matches</span><strong>0</strong><small>Keep exploring</small></div><div><span>Unread messages</span><strong>0</strong><small>All caught up</small></div><div><span>Free trial</span><strong>7 days</strong><small>Then $1/month</small></div></div><div className="section-heading"><div><span className="eyebrow">Curated for you</span><h2>Recommended for You</h2></div><Link to="/discover">View all →</Link></div><div className="profile-grid platform-grid">{profiles.map((profile) => <MemberCard key={profile.id} profile={profile} presence={presence} onLike={() => {}} />)}</div></>; }

function ProfileEditor() { const [profile, setProfile] = useState(null); const [form, setForm] = useState({ bio: '', city: '', relationshipGoal: '', interests: '', values: '' }); const [photo, setPhoto] = useState(''); const [message, setMessage] = useState(''); useEffect(() => { request('/me').then(({ data }) => { setProfile(data); setForm({ bio: data.bio, city: data.city, relationshipGoal: data.relationshipGoal, interests: data.interests.join(', '), values: data.values.join(', ') }); }).catch(() => {}); }, []); const update = (event) => setForm({ ...form, [event.target.name]: event.target.value }); async function save(event) { event.preventDefault(); const result = await request('/me', { method: 'PATCH', body: JSON.stringify({ bio: form.bio, city: form.city, relationshipGoal: form.relationshipGoal, interests: form.interests.split(',').map((value) => value.trim()).filter(Boolean), values: form.values.split(',').map((value) => value.trim()).filter(Boolean) }) }); setProfile(result.data); setMessage('Profile changes saved.'); } if (!profile) return <div className="platform-loading">Loading profile...</div>; return <><PageHeader eyebrow="My Profile" title="Build a profile that feels like you." text="Private account information is never shown publicly." /><div className="editor-layout"><form className="editor-card" onSubmit={save}><div className="photo-upload"><div className="profile-avatar-large">{photo ? <img src={photo} alt="Profile preview" /> : profile.firstName[0]}</div><label className="button secondary">{photo ? 'Replace photo' : 'Add profile photo'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) setPhoto(URL.createObjectURL(file)); }} /></label><small>Local preview only. Cloud media storage is not configured.</small></div><label>About me<textarea name="bio" value={form.bio} onChange={update} rows="5" maxLength="600" placeholder="Tell people what matters to you..." /></label><label>City or region<input name="city" value={form.city} onChange={update} /></label><label>Relationship goal<select name="relationshipGoal" value={form.relationshipGoal} onChange={update}><option>Long-term relationship</option><option>Marriage</option><option>Long-distance relationship</option></select></label><label>Interests <small>Separate with commas</small><input name="interests" value={form.interests} onChange={update} placeholder="Travel, music, books" /></label><label>Values <small>Separate with commas</small><input name="values" value={form.values} onChange={update} placeholder="Kindness, family, growth" /></label>{message && <p className="success">{message}</p>}<button className="button button-gradient" type="submit">Save changes</button></form><aside className="editor-card privacy-card"><span className="empty-icon">♢</span><h2>Privacy by design</h2><p>Your email, phone number, password, legal name, and verification information remain private.</p><div className="checklist"><span className="done">✓ Public display name</span><span className="done">✓ Country and region</span><span className="done">✓ Relationship goal</span><span>○ Profile photo verification</span><span>○ Additional languages</span></div></aside></div></>; }

function StructuredProfileEditor() {
	const [profile, setProfile] = useState(null); const [interests, setInterests] = useState({}); const [message, setMessage] = useState(''); const [uploadingPhoto, setUploadingPhoto] = useState(false);
	const [suggestions, setSuggestions] = useState([]);
	const [locationVisibility, setLocationVisibility] = useState('exact');
	const [form, setForm] = useState({ bio: '', displayName: '', city: '', relationshipStatus: 'Single', relationshipGoal: 'Serious relationship', occupation: '', education: '', languages: '', selectedInterests: [], hobbies: '', idealPartner: '', preferredAgeMin: 22, preferredAgeMax: 32, preferredGender: 'Everyone', preferredCountries: '', distance: 'Worldwide' });
	useEffect(() => { Promise.all([request('/me'), request('/interests'), request('/ai/profile-suggestions')]).then(([me, interestResult, aiResult]) => { const data = me.data; setProfile(data); setInterests(interestResult.data); setSuggestions(aiResult.data.suggestions); setLocationVisibility(data.locationVisibility || 'exact'); setForm({ bio: data.bio || '', displayName: data.displayName || data.firstName, city: data.city || '', relationshipStatus: data.relationshipStatus || 'Single', relationshipGoal: data.relationshipGoal || 'Serious relationship', occupation: data.occupation || '', education: data.education || '', languages: (data.languages || []).join(', '), selectedInterests: data.interests || [], hobbies: (data.hobbies || []).join(', '), idealPartner: data.idealPartner || '', preferredAgeMin: data.preferredAgeMin || 22, preferredAgeMax: data.preferredAgeMax || 32, preferredGender: data.preferredGender || 'Everyone', preferredCountries: (data.preferredCountries || []).join(', '), distance: data.distance || 'Worldwide' }); }).catch(() => {}); }, []);
	const update = (event) => setForm({ ...form, [event.target.name]: event.target.value }); const toggleInterest = (value) => setForm({ ...form, selectedInterests: form.selectedInterests.includes(value) ? form.selectedInterests.filter((item) => item !== value) : [...form.selectedInterests, value] });
	async function save(event) { event.preventDefault(); const list = (value) => value.split(',').map((item) => item.trim()).filter(Boolean); const result = await request('/me', { method: 'PATCH', body: JSON.stringify({ ...form, interests: form.selectedInterests, languages: list(form.languages), hobbies: list(form.hobbies), preferredCountries: list(form.preferredCountries).map((country) => country.toUpperCase()), preferredAgeMin: Number(form.preferredAgeMin), preferredAgeMax: Number(form.preferredAgeMax), locationVisibility }) }); setProfile(result.data); setMessage('Profile changes saved.'); }
	async function uploadPhotos(event) {
		const files = Array.from(event.currentTarget.files || []);
		event.currentTarget.value = '';
		if (!files.length) return;
		if ((profile.photos || []).length + files.length > 6) {
			setMessage('You can add up to 6 profile photos.');
			return;
		}
		setUploadingPhoto(true);
		try {
			for (const file of files) {
				if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP photo.');
				if (file.size > 8 * 1024 * 1024) throw new Error('Each photo must be smaller than 8 MB.');
				const result = await request('/me/photos/upload', {
					method: 'POST',
					headers: { 'Content-Type': file.type },
					body: file
				});
				setProfile(result.data);
			}
			setMessage('Photo added to your gallery.');
		} catch (error) {
			setMessage(error.message);
		} finally {
			setUploadingPhoto(false);
		}
	}
	async function removePhoto(id) {
		try {
			const result = await request(`/me/photos/${id}`, { method: 'DELETE' });
			setProfile(result.data);
			setMessage('Photo removed from your gallery.');
		} catch (error) {
			setMessage(error.message);
		}
	}
	if (!profile) return <div className="platform-loading">Loading profile...</div>;
	return <><PageHeader eyebrow="My Profile" title="Build a profile that feels like you." text="Structured details help BGLove explain compatible connections." /><div className="editor-layout"><form className="editor-card" onSubmit={save}><h2>About me</h2><div className="form-row"><label>Display name<input name="displayName" value={form.displayName} onChange={update} /></label><label>City or location<input name="city" value={form.city} onChange={update} /></label></div><div className="form-row"><label>Relationship status<select name="relationshipStatus" value={form.relationshipStatus} onChange={update}><option>Single</option><option>Divorced</option><option>Widowed</option></select></label><label>Relationship goal<select name="relationshipGoal" value={form.relationshipGoal} onChange={update}><option>Friendship</option><option>Dating</option><option>Serious relationship</option><option>Marriage</option></select></label></div><label>Short bio<textarea name="bio" value={form.bio} onChange={update} rows="4" maxLength="600" /></label><div className="form-row"><label>Occupation<input name="occupation" value={form.occupation} onChange={update} /></label><label>Education<input name="education" value={form.education} onChange={update} /></label></div><h2>Interests</h2>{Object.entries(interests).map(([category, values]) => <fieldset key={category}><legend>{category}</legend><div className="tags">{values.map((value) => <button type="button" className={`tag-choice ${form.selectedInterests.includes(value) ? 'selected' : ''}`} key={value} onClick={() => toggleInterest(value)}>{value}</button>)}</div></fieldset>)}<label>Languages <small>Comma separated</small><input name="languages" value={form.languages} onChange={update} placeholder="English, Amharic" /></label><label>Hobbies <small>Comma separated</small><input name="hobbies" value={form.hobbies} onChange={update} placeholder="Dancing, gardening" /></label><h2>I&apos;m looking for</h2><div className="form-row"><label>Age from<input name="preferredAgeMin" type="number" min="18" max="100" value={form.preferredAgeMin} onChange={update} /></label><label>Age to<input name="preferredAgeMax" type="number" min="18" max="100" value={form.preferredAgeMax} onChange={update} /></label></div><div className="form-row"><label>Gender<select name="preferredGender" value={form.preferredGender} onChange={update}><option>Men</option><option>Women</option><option>Everyone</option></select></label><label>Distance<select name="distance" value={form.distance} onChange={update}><option>Nearby</option><option>Same country</option><option>Worldwide</option></select></label></div><label>Preferred countries <small>ISO country codes, comma separated</small><input name="preferredCountries" value={form.preferredCountries} onChange={update} placeholder="ET, KE, ZA" /></label><label>Ideal partner<textarea name="idealPartner" value={form.idealPartner} onChange={update} rows="3" /></label>{message && <p className="success">{message}</p>}<button className="button button-gradient" type="submit">Save changes</button></form><aside className="editor-card privacy-card"><h2>Photo gallery</h2><p>Choose photos from your phone or computer. JPEG, PNG, or WebP; up to 8 MB each and 6 photos total. Photos are public and removable.</p><div className="gallery-list">{(profile.photos || []).map((photo) => <div key={photo.id}><img src={photo.url} alt="Profile gallery" /><button type="button" onClick={() => removePhoto(photo.id)} aria-label="Delete photo">×</button></div>)}</div>{(profile.photos || []).length === 0 && <p className="gallery-empty">Your gallery is empty. Add a photo to help complete your profile.</p>}<label className="button secondary photo-picker">{uploadingPhoto ? 'Uploading…' : 'Choose photos from device'}<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploadingPhoto || (profile.photos || []).length >= 6} onChange={uploadPhotos} /></label><small className="photo-help">On a phone, choose your photo library or camera when prompted.</small>{message && <p className="success" role="status">{message}</p>}<div className="checklist"><span className="done">✓ Public profile details</span><span className="done">✓ Matching preferences</span><span>○ Profile photo verification</span><span>○ Identity verification</span></div></aside></div></>;
}

function MatchesPanel() { const [matches, setMatches] = useState([]); useEffect(() => { request('/matches').then(({ data }) => setMatches(data)).catch(() => {}); }, []); return <><PageHeader eyebrow="Matches" title="Mutual connections, made visible." text="When interest is shared, your match will appear here." /><div className="empty-panel">{matches.length ? matches.map((match) => <div className="match-row" key={match.id}><Avatar name={match.users[0]?.firstName} /><strong>{match.users[0]?.firstName}</strong><Link className="button button-gradient" to="/messages">Start chat</Link></div>) : <><span className="empty-icon">♡</span><h2>No matches yet</h2><p>Your next connection may be just around the world. Explore profiles and see where a mutual like leads.</p><Link className="button button-gradient" to="/discover">Discover people</Link></>}</div></>; }
function NotificationsPanel() { const [notifications, setNotifications] = useState([]); useEffect(() => { request('/notifications').then(({ data }) => setNotifications(data)).catch(() => {}); }, []); return <><PageHeader eyebrow="Notifications" title="Stay close to what matters." text="Match, message, and account updates appear here." /><div className="notification-list">{notifications.length ? notifications.map((item) => <article key={item.id}><span className="notification-icon">✦</span><div><strong>{item.message}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></div></article>) : <div className="empty-panel"><span className="empty-icon">♢</span><h2>You&apos;re all caught up.</h2><p>New matches, messages, and security updates will appear here.</p></div>}</div></>; }
function SettingsPanel() {
	const [settings, setSettings] = useState({ showLive: true, showLastActive: true, readReceipts: true, matchNotifications: true, messageNotifications: true, locale: 'en', translationEnabled: false, reducedMotion: false });
	const [message, setMessage] = useState('');
	useEffect(() => { request('/settings').then(({ data }) => setSettings(data)).catch(() => {}); }, []);
	const toggle = (event) => setSettings((current) => ({ ...current, [event.target.name]: event.target.checked }));
	const save = async () => { try { const result = await request('/settings', { method: 'PATCH', body: JSON.stringify(settings) }); setSettings(result.data); setMessage('Privacy settings saved.'); } catch (err) { setMessage(err.message); } };
	return <><PageHeader eyebrow="Settings" title="Control your experience." text="Privacy, language, and accessibility settings are saved to your account." /><div className="settings-card"><label><span><strong>Show when I&apos;m Live</strong><small>Let matches see when you are actively using BGLove.</small></span><input name="showLive" type="checkbox" checked={settings.showLive} onChange={toggle} /></label><label><span><strong>Show last active</strong><small>Allow recent activity to be shown when you are offline.</small></span><input name="showLastActive" type="checkbox" checked={settings.showLastActive} onChange={toggle} /></label><label><span><strong>Read receipts</strong><small>Let conversations know when you have read a message.</small></span><input name="readReceipts" type="checkbox" checked={settings.readReceipts} onChange={toggle} /></label><label><span><strong>Match notifications</strong><small>Notify me when two people like each other.</small></span><input name="matchNotifications" type="checkbox" checked={settings.matchNotifications} onChange={toggle} /></label><label><span><strong>Message notifications</strong><small>Notify me when a match sends a message.</small></span><input name="messageNotifications" type="checkbox" checked={settings.messageNotifications} onChange={toggle} /></label><label><span><strong>Optional message translation</strong><small>Send messages through a configured translation provider.</small></span><input name="translationEnabled" type="checkbox" checked={settings.translationEnabled} onChange={toggle} /></label><label><span><strong>Reduced motion</strong><small>Minimize decorative animations.</small></span><input name="reducedMotion" type="checkbox" checked={settings.reducedMotion} onChange={toggle} /></label><label><span><strong>Interface language</strong><small>Choose your preferred locale.</small></span><select name="locale" value={settings.locale} onChange={(event) => setSettings((current) => ({ ...current, locale: event.target.value }))}><option value="en">English</option><option value="am">Amharic</option><option value="fr">French</option><option value="de">German</option><option value="sw">Swahili</option></select></label>{message && <p className="success">{message}</p>}<button className="button button-gradient" type="button" onClick={save}>Save settings</button></div></>;
}
function MessagesPanel() {
	const [conversations, setConversations] = useState([]);
	const [activeId, setActiveId] = useState('');
	const [messages, setMessages] = useState([]);
	const [draft, setDraft] = useState('');
	const [notice, setNotice] = useState('');
	const [recording, setRecording] = useState(false);
	const [callState, setCallState] = useState('');
	const recorderRef = useRef(null);
	const voiceChunksRef = useRef([]);
	const socketRef = useRef(null);
	const peerRef = useRef(null);
	const localVideoRef = useRef(null);
	const remoteVideoRef = useRef(null);
	const callIdRef = useRef('');
	useEffect(() => {
		request('/conversations').then(({ data }) => { setConversations(data); if (data[0]) setActiveId(data[0].id); }).catch((err) => setNotice(err.message));
	}, []);
	useEffect(() => {
		if (!activeId) return;
		request(`/messages?conversationId=${encodeURIComponent(activeId)}`).then(({ data }) => setMessages(data)).catch((err) => setNotice(err.message));
		request('/messages/read', { method: 'PATCH', body: JSON.stringify({ conversationId: activeId }) }).catch(() => {});
		const token = localStorage.getItem('bglove_token');
		const socket = io({ auth: { token } });
		socketRef.current = socket;
		socket.emit('conversation:join', { conversationId: activeId });
		socket.on('message:new', (message) => setMessages((current) => message.conversationId === activeId ? [...current, message] : current));
		socket.on('call:offer', async ({ callId, kind, sdp, callerId }) => {
			callIdRef.current = callId;
			setCallState(`Incoming ${kind} call`);
			const accepted = window.confirm(`Incoming ${kind} call. Accept?`);
			if (!accepted) { socket.emit('call:reject', { callerId, callId }); setCallState('Call declined'); return; }
			try {
				const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === 'video' });
				if (localVideoRef.current) localVideoRef.current.srcObject = stream;
				const peer = new RTCPeerConnection();
				peerRef.current = peer;
				callIdRef.current = crypto.randomUUID();
				stream.getTracks().forEach((track) => peer.addTrack(track, stream));
				peer.ontrack = (event) => { if (remoteVideoRef.current) remoteVideoRef.current.srcObject = event.streams[0]; };
				peer.onicecandidate = (event) => { if (event.candidate) socket.emit('call:ice', { recipientId: callerId, callId, candidate: event.candidate }); };
				await peer.setRemoteDescription(sdp);
				const answer = await peer.createAnswer();
				await peer.setLocalDescription(answer);
				socket.emit('call:answer', { callerId, callId, sdp: answer });
				setCallState('Call connected');
			} catch (err) { setNotice(err.message || 'Camera or microphone permission was denied.'); socket.emit('call:reject', { callerId, callId }); }
		});
		socket.on('call:answer', async ({ sdp }) => {
			if (peerRef.current) { await peerRef.current.setRemoteDescription(sdp); setCallState('Call connected'); }
		});
		socket.on('call:ice', async ({ candidate }) => { if (peerRef.current && candidate) await peerRef.current.addIceCandidate(candidate); });
		socket.on('call:end', () => { peerRef.current?.close(); peerRef.current = null; setCallState('Call ended'); });
		socket.on('call:unavailable', () => setCallState('The other member is unavailable.'));
		return () => { socket.disconnect(); socketRef.current = null; };
	}, [activeId]);
	const send = async (event) => {
		event.preventDefault();
		if (!draft.trim()) return;
		try {
			const result = await request('/messages', { method: 'POST', body: JSON.stringify({ conversationId: activeId, body: draft.trim() }) });
			setMessages((current) => [...current, result.data]);
			setDraft('');
		} catch (err) { setNotice(err.message); }
	};
	const toggleVoiceRecording = async () => {
		if (recording) { recorderRef.current?.stop(); setRecording(false); return; }
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			const recorder = new MediaRecorder(stream);
			voiceChunksRef.current = [];
			recorder.ondataavailable = (event) => { if (event.data.size) voiceChunksRef.current.push(event.data); };
			recorder.onstop = async () => {
				const blob = new Blob(voiceChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
				stream.getTracks().forEach((track) => track.stop());
				if (blob.size > 1400000) { setNotice('Voice message is too large. Record a shorter message.'); return; }
				const reader = new FileReader();
				reader.onload = async () => {
					const result = await request('/messages', { method: 'POST', body: JSON.stringify({ conversationId: activeId, kind: 'voice', body: reader.result }) });
					setMessages((current) => [...current, result.data]);
				};
				reader.readAsDataURL(blob);
			};
			recorder.start();
			recorderRef.current = recorder;
			setRecording(true);
		} catch (err) { setNotice(err.message || 'Microphone permission was denied.'); }
	};
	const startCall = async (kind) => {
		if (!active) return;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === 'video' });
			if (localVideoRef.current) localVideoRef.current.srcObject = stream;
			const peer = new RTCPeerConnection();
			peerRef.current = peer;
			stream.getTracks().forEach((track) => peer.addTrack(track, stream));
			peer.ontrack = (event) => { if (remoteVideoRef.current) remoteVideoRef.current.srcObject = event.streams[0]; };
			peer.onicecandidate = (event) => { if (event.candidate) socketRef.current?.emit('call:ice', { recipientId: active.user.id, callId: callIdRef.current, candidate: event.candidate }); };
			const offer = await peer.createOffer();
			await peer.setLocalDescription(offer);
			socketRef.current?.emit('call:offer', { recipientId: active.user.id, callId: callIdRef.current, kind, sdp: offer });
			setCallState(`Calling ${active.user.firstName}...`);
		} catch (err) { setNotice(err.message || 'Camera or microphone permission was denied.'); }
	};
	const endCall = () => {
		if (callIdRef.current && active) socketRef.current?.emit('call:end', { recipientId: active.user.id, callId: callIdRef.current });
		peerRef.current?.close();
		peerRef.current = null;
		setCallState('Call ended');
	};
	const active = conversations.find((conversation) => conversation.id === activeId);
	return <><PageHeader eyebrow="Messages" title="Private conversations." text="Messages are available only inside mutual matches." />{notice && <p className="notice">{notice}</p>}<div className="messages-layout"><aside className="conversation-list">{conversations.length ? conversations.map((conversation) => <button type="button" key={conversation.id} className={conversation.id === activeId ? 'active' : ''} onClick={() => setActiveId(conversation.id)}><Avatar name={conversation.user?.firstName} /><span><strong>{conversation.user?.firstName}</strong><small>{conversation.lastMessage?.body || 'Start the conversation'}</small></span></button>) : <div className="empty-panel compact"><h2>No conversations</h2><p>Mutual matches can send messages here.</p></div>}</aside><section className="chat-panel">{active ? <><header><Avatar name={active.user?.firstName} /><strong>{active.user?.firstName}</strong><div className="call-actions"><button type="button" onClick={() => startCall('audio')} aria-label="Start audio call">☎</button><button type="button" onClick={() => startCall('video')} aria-label="Start video call">◉</button></div></header>{callState && <div className="call-status"><span>{callState}</span>{peerRef.current && <button type="button" onClick={endCall}>End call</button>}</div>}<div className="call-videos"><video ref={localVideoRef} autoPlay muted playsInline /><video ref={remoteVideoRef} autoPlay playsInline /></div><div className="message-thread">{messages.map((message) => <div key={message.id} className={message.senderId === active.user?.id ? 'message received' : 'message sent'}>{message.kind === 'voice' ? <audio controls src={message.body} /> : <span>{message.body}</span>}<small>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{message.readAt ? ' · Read' : ''}</small></div>)}</div><form className="message-compose" onSubmit={send}><input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength="4000" placeholder="Write a message..." /><button type="button" className={recording ? 'voice-button recording' : 'voice-button'} onClick={toggleVoiceRecording} aria-label={recording ? 'Stop voice recording' : 'Record voice message'}>{recording ? '■' : '●'}</button><button className="button button-gradient" type="submit">Send</button></form></> : <div className="empty-panel compact"><span className="empty-icon">▣</span><h2>Your inbox is quiet</h2></div>}</section></div></>;
}
function SafetyPanel() {
	const [candidateId, setCandidateId] = useState('');
	const [category, setCategory] = useState('harassment');
	const [details, setDetails] = useState('');
	const [message, setMessage] = useState('');
	const submit = async (event) => { event.preventEvent?.(); event.preventDefault(); if (!candidateId.trim()) return setMessage('Enter a member ID.'); try { await request('/reports', { method: 'POST', body: JSON.stringify({ userId: candidateId.trim(), category, details }) }); setMessage('Report submitted for review.'); setDetails(''); } catch (err) { setMessage(err.message); } };
	const block = async () => { if (!candidateId.trim()) return setMessage('Enter a member ID.'); try { await request('/blocks', { method: 'POST', body: JSON.stringify({ userId: candidateId.trim() }) }); setMessage('Member blocked. You will not see each other in recommendations.'); } catch (err) { setMessage(err.message); } };
	return <><PageHeader eyebrow="Safety Center" title="Your boundaries come first." text="Never send money, passwords, or verification codes." /><div className="editor-layout"><section className="editor-card"><h2>Block or report a member</h2><label>Member ID<input value={candidateId} onChange={(event) => setCandidateId(event.target.value)} placeholder="Paste the profile ID" /></label><label>Report category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="spam">Spam</option><option value="harassment">Harassment</option><option value="inappropriate-content">Inappropriate content</option><option value="impersonation">Impersonation</option><option value="scam">Scam</option><option value="other">Other</option></select></label><label>Details<textarea rows="4" value={details} onChange={(event) => setDetails(event.target.value)} maxLength="1000" /></label>{message && <p className="success">{message}</p>}<div className="card-actions"><button className="button secondary" type="button" onClick={block}>Block member</button><button className="button button-gradient" type="button" onClick={submit}>Submit report</button></div></section><aside className="editor-card privacy-card"><h2>Safety reminders</h2><p>Meet in public, verify before traveling, and contact local authorities if you feel in immediate danger.</p></aside></div></>;
}
function SubscriptionPanel() {
	const [plans, setPlans] = useState([]);
	const [subscription, setSubscription] = useState(null);
	const [provider, setProvider] = useState('bank-transfer');
	const [currency, setCurrency] = useState('USD');
	const [proofUrl, setProofUrl] = useState('');
	const [message, setMessage] = useState('');
	const [contact, setContact] = useState(null);
	useEffect(() => { Promise.all([request('/subscription/plans'), request('/subscription'), request('/support/contact')]).then(([planResult, subResult, contactResult]) => { setPlans(planResult.data); setSubscription(subResult.data); setContact(contactResult.data); }).catch((err) => setMessage(err.message)); }, []);
	const initiate = async () => { try { const plan = plans.find((item) => item.id === 'premium'); const result = await request('/payments/initiate', { method: 'POST', body: JSON.stringify({ provider, planId: 'premium', amount: plan?.price || 1, currency, proofUrl: proofUrl || undefined }) }); setMessage(provider === 'bank-transfer' ? `Payment submitted for review. Reference: ${result.data.providerReference}` : result.message || 'Payment provider process started. No premium access is activated until server verification.'); } catch (err) { setMessage(err.message); } };
	return <><PageHeader eyebrow="Subscription" title="Choose your membership." text="Premium is activated only after trusted payment verification." /><div className="editor-layout"><section className="editor-card">{plans.map((plan) => <article key={plan.id}><h2>{plan.name}</h2><strong>{plan.price} {plan.currency}/{plan.period}</strong><ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul></article>)}</section><aside className="editor-card"><h2>Payment method</h2><label>Method<select value={provider} onChange={(event) => setProvider(event.target.value)}><option value="bank-transfer">Bank transfer</option><option value="paypal">PayPal</option><option value="telebirr">Telebirr</option><option value="card">Credit or debit card</option></select></label><label>Currency<select value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="USD">USD</option><option value="ETB">ETB</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></label>{provider === 'bank-transfer' && <label>Proof of payment URL<input type="url" value={proofUrl} onChange={(event) => setProofUrl(event.target.value)} placeholder="https://..." /></label>}<button className="button button-gradient" type="button" onClick={initiate}>Continue securely</button>{message && <p className="success">{message}</p>}<p>Payment assistance: {contact && <a href={contact.whatsappUrl} target="_blank" rel="noreferrer">{contact.phone}</a>}</p></aside></div></>;
}
function AdminPanel() {
	const [stats, setStats] = useState(null);
	const [reports, setReports] = useState([]);
	const [payments, setPayments] = useState([]);
	const [message, setMessage] = useState('');
	useEffect(() => { Promise.all([request('/admin/statistics'), request('/admin/reports'), request('/admin/payments')]).then(([s, r, p]) => { setStats(s.data); setReports(r.data); setPayments(p.data); }).catch((err) => setMessage(err.message)); }, []);
	const reviewPayment = async (id, status) => { try { const result = await request(`/admin/payments/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); setPayments((current) => current.map((payment) => payment.id === id ? result.data : payment)); setMessage(`Payment ${status.toLower}`); } catch (err) { setMessage(err.message); } };
	return <><PageHeader eyebrow="Administration" title="Platform operations." text="Authorized review and monitoring tools." />{message && <p className="notice">{message}</p>}<div className="stats-row">{stats && Object.entries(stats).map(([label, value]) => <div key={label}><span>{label.replace(/([A-Z])/g, ' $1')}</span><strong>{value}</strong></div>)}</div><section className="editor-card"><h2>Payments</h2>{payments.map((payment) => <article className="match-row" key={payment.id}><span><strong>{payment.providerReference}</strong><small>{payment.amount} {payment.currency} · {payment.status}</small></span>{payment.status === 'PENDING' && <><button className="button secondary" type="button" onClick={() => reviewPayment(payment.id, 'REJECTED')}>Reject</button><button className="button button-gradient" type="button" onClick={() => reviewPayment(payment.id, 'APPROVED')}>Approve</button></>}</article>)}</section><section className="editor-card"><h2>Open reports</h2>{reports.filter((report) => report.status === 'OPEN').map((report) => <article key={report.id}><strong>{report.category}</strong><p>{report.details || 'No details supplied.'}</p></article>)}</section></>;
}
function FeaturePanel({ page }) { const data = { 'ai-matchmaker': ['AI Matchmaker', 'Discover connections that align with your selected criteria. Recommendations explain shared attributes and never claim guaranteed compatibility.'], calendar: ['Shared calendar', 'Time-zone friendly planning is available in conversations after mutual matches.'] }; const [title, text] = data[page]; return <><PageHeader eyebrow="BGLove platform" title={title} text={text} /><div className="empty-panel"><span className="empty-icon">✦</span><h2>{page === 'ai-matchmaker' ? 'Recommendations are live in Discover.' : 'Planning is available in matched conversations.'}</h2>{page === 'ai-matchmaker' ? <Link className="button button-gradient" to="/discover">Open Discover</Link> : <Link className="button button-gradient" to="/messages">Open Messages</Link>}</div></>; }

export function AuthenticatedPlatform({ page = 'home' }) { const content = page === 'home' ? <HomePanel /> : page === 'profile' ? <StructuredProfileEditor /> : page === 'matches' ? <MatchesPanel /> : page === 'messages' ? <MessagesPanel /> : page === 'notifications' ? <NotificationsPanel /> : page === 'settings' ? <SettingsPanel /> : page === 'safety' ? <SafetyPanel /> : page === 'subscription' ? <SubscriptionPanel /> : page === 'admin' ? <AdminPanel /> : <FeaturePanel page={page} />; return <PlatformShell>{content}</PlatformShell>; }