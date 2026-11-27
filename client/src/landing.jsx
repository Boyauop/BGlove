import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './landing.css';
import appPhoto from '../animation .png/app.png';
import etPhoto from '../animation .png/et.png';
import apPhoto from '../animation .png/ap.png';

const photos = [
  {
    src: appPhoto,
    alt: 'A couple sharing a joyful embrace',
    caption: 'A little joy, shared',
    position: 'center 42%'
  },
  {
    src: etPhoto,
    alt: 'A woman wearing traditional Ethiopian clothing and jewelry',
    caption: 'A world of stories',
    position: 'center 38%'
  },
  {
    src: apPhoto,
    alt: 'A couple sharing an intimate moment beneath warm lights',
    caption: 'Closer, wherever you are',
    position: 'center 48%'
  }
];

const slogans = [
  'LOVE HAS NO BORDERS.',
  'ONE WORLD. MILLIONS OF HEARTS. ONE CONNECTION.',
  'YOUR STORY BEGINS HERE.',
  'WHERE DISTANCES DISAPPEAR AND HEARTS CONNECT.',
  'MEET SOMEONE WHO CHANGES EVERYTHING.',
  'DIFFERENT COUNTRIES. DIFFERENT CULTURES. ONE BEAUTIFUL CONNECTION.',
  'FIND YOUR PERSON. FIND YOUR WORLD.'
];

function CinematicHero() {
  const [activePhoto, setActivePhoto] = useState(0);
  const [activeSlogan, setActiveSlogan] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setInterval(() => {
      setActivePhoto((current) => (current + 1) % photos.length);
      setActiveSlogan((current) => (current + 1) % slogans.length);
    }, 6800);
    return () => window.clearInterval(timer);
  }, [playing]);

  const selectPhoto = (index) => {
    setActivePhoto(index);
    setActiveSlogan(index);
  };

  const showNextPhoto = (direction) => {
    const next = (activePhoto + direction + photos.length) % photos.length;
    selectPhoto(next);
  };

  return (
    <section className="cinematic-hero" aria-label="BGLove global dating">
      <div className="cinematic-backdrop" aria-hidden="true">
        {photos.map((photo, index) => (
          <img
            key={photo.src}
            className={`cinematic-photo photo-${index}${activePhoto === index ? ' is-active' : ''}`}
            src={photo.src}
            alt=""
            style={{ objectPosition: photo.position }}
            loading={index === 0 ? 'eager' : 'lazy'}
            fetchPriority={index === 0 ? 'high' : 'auto'}
          />
        ))}
        <div className="cinematic-shade" />
        <div className="cinematic-light" />
        <div className="cinematic-grain" />
      </div>

      <div className="cinematic-content">
        <div className="cinematic-copy">
          <span className="cinematic-eyebrow"><i /> A world of possibility, one connection at a time</span>
          <h1 key={activeSlogan} className="cinematic-title">{slogans[activeSlogan]}</h1>
          <p>Meet people around the world who share your interests, values, and relationship goals.</p>
          <div className="cinematic-actions">
            <Link className="button button-gradient" to="/register">Begin your story <span aria-hidden="true">→</span></Link>
            <Link className="cinematic-login" to="/login">Already a member? <span>Sign in</span></Link>
          </div>
          <div className="cinematic-proof" aria-label="BGLove values">
            <span><i aria-hidden="true">✦</i> Adults 18+ only</span>
            <span><i aria-hidden="true">✦</i> Privacy first</span>
            <span><i aria-hidden="true">✦</i> Made for real connection</span>
          </div>
        </div>

        <div className="cinematic-caption" aria-live="polite">
          <span className="caption-index">0{activePhoto + 1} <i>/</i> 0{photos.length}</span>
          <span key={activePhoto} className="caption-text">{photos[activePhoto].caption}</span>
        </div>

        <div className="cinematic-controls" aria-label="Hero slideshow controls">
          <div className="cinematic-thumbnails">
            {photos.map((photo, index) => (
              <button
                key={photo.src}
                className={`cinematic-thumbnail${activePhoto === index ? ' selected' : ''}`}
                type="button"
                aria-label={`Show photo ${index + 1}: ${photo.alt}`}
                aria-current={activePhoto === index ? 'true' : undefined}
                onClick={() => selectPhoto(index)}
              >
                <img src={photo.src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          <div className="cinematic-buttons">
            <button type="button" onClick={() => showNextPhoto(-1)} aria-label="Previous photo">←</button>
            <button
              type="button"
              onClick={() => setPlaying((current) => !current)}
              aria-label={playing ? 'Pause slideshow' : 'Resume slideshow'}
              aria-pressed={!playing}
            >
              {playing ? 'Ⅱ' : '▶'}
            </button>
            <button type="button" onClick={() => showNextPhoto(1)} aria-label="Next photo">→</button>
          </div>
        </div>
      </div>
      <div className="cinematic-spark cinematic-spark-one" aria-hidden="true">✦</div>
      <div className="cinematic-spark cinematic-spark-two" aria-hidden="true">✧</div>
    </section>
  );
}

export { CinematicHero };
