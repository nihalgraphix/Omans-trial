import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAvatarSrcCandidates,
  buildGooglePhotoVariants,
  computeDistanceKm,
  computeProfileCompletion,
  extractGooglePhotoUrl,
  getUserInitials,
  isGoogleHostedPhotoUrl,
  MAX_AVATAR_URL_LENGTH,
  resolveEffectiveAvatarUrl,
  resolveProfileAvatarSaveState,
  validateAvatarUrl,
} from './profileUtils';

describe('Profile Utilities', () => {
  it('computes clean two-letter initials from full name, shop name, or email', () => {
    assert.equal(getUserInitials('Irene Brooks', '', ''), 'IB');
    assert.equal(getUserInitials('', 'Omans Fresh Mart', ''), 'OF');
    assert.equal(getUserInitials('', '', 'nihal.graphix@gmail.com'), 'NG');
    assert.equal(getUserInitials('Salman', '', ''), 'SA');
  });

  it('calculates accurate Haversine distance between two coordinates', () => {
    assert.equal(computeDistanceKm(12.9716, 77.5946, 12.9716, 77.5946), 0);
    // ~10.8 km across central Bengaluru
    const dist = computeDistanceKm(12.9716, 77.5946, 12.9352, 77.6245);
    assert.ok(dist > 4 && dist < 7, `expected ~5.2km, got ${dist}`);
  });

  it('validates safe avatar URLs and rejects oversized or javascript URLs', () => {
    assert.equal(validateAvatarUrl('').valid, true);
    assert.equal(validateAvatarUrl('https://example.com/photo.jpg').valid, true);
    assert.equal(validateAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==').valid, true);
    assert.equal(validateAvatarUrl('javascript:alert(1)').valid, false);
    const huge = `data:image/jpeg;base64,${'A'.repeat(MAX_AVATAR_URL_LENGTH + 10)}`;
    assert.equal(validateAvatarUrl(huge).valid, false);
  });

  it('tracks profile completion percentage and missing fields accurately', () => {
    const partial = computeProfileCompletion({
      fullName: 'Aarav Nair',
      shopName: 'Omans Retail',
      phone: '',
      deliveryAddress: '',
      avatarUrl: '',
    });
    assert.equal(partial.completedCount, 2);
    assert.equal(partial.percent, 33);
    assert.ok(partial.missing.includes('Profile Photo'));
    assert.ok(partial.missing.includes('Pinned Map Coordinates'));

    const complete = computeProfileCompletion({
      fullName: 'Aarav Nair',
      shopName: 'Omans Retail',
      phone: '+91 9876543210',
      deliveryAddress: 'MG Road, Bengaluru',
      deliveryLat: 12.9716,
      deliveryLng: 77.5946,
      avatarUrl: 'https://example.com/avatar.jpg',
    });
    assert.equal(complete.percent, 100);
    assert.equal(complete.missing.length, 0);
  });

  it('uses Google account profile image by default until changed in web', () => {
    const googleUrl = 'https://lh3.googleusercontent.com/a/default-avatar';
    const customUrl = 'https://cdn.example.com/custom-shop.jpg';

    assert.equal(
      extractGooglePhotoUrl({
        photoURL: null,
        providerData: [{ providerId: 'google.com', photoURL: googleUrl }],
      }),
      googleUrl
    );
    assert.equal(
      extractGooglePhotoUrl(
        { photoURL: null, providerData: [] },
        'http://lh3.googleusercontent.com/a/legacy-http'
      ),
      'https://lh3.googleusercontent.com/a/legacy-http'
    );

    assert.equal(
      extractGooglePhotoUrl(
        { photoURL: null, providerData: [] },
        '//lh3.googleusercontent.com/a/protocol-rel'
      ),
      'https://lh3.googleusercontent.com/a/protocol-rel'
    );

    // Default uses Google photo when not customized
    assert.equal(
      resolveEffectiveAvatarUrl({ avatarUrl: '', googlePhotoUrl: googleUrl, avatarCustomized: false }),
      googleUrl
    );
    assert.equal(
      resolveEffectiveAvatarUrl({ avatarUrl: '', avatarCustomized: false }, googleUrl),
      googleUrl
    );

    // Legacy or stuck avatarCustomized=true with empty avatarUrl self-heals to Google photo
    assert.equal(
      resolveEffectiveAvatarUrl({ avatarUrl: '', googlePhotoUrl: googleUrl, avatarCustomized: true }),
      googleUrl
    );
    assert.equal(
      resolveEffectiveAvatarUrl({ avatarUrl: '', avatarCustomized: true }, googleUrl),
      googleUrl
    );

    // Saving unrelated profile fields without changing photo preserves Google default
    const savedProfile = resolveProfileAvatarSaveState({
      currentAvatarUrl: '',
      currentGooglePhotoUrl: googleUrl,
      currentAvatarCustomized: false,
      incomingAvatarUrl: '',
    });
    assert.equal(savedProfile.avatarCustomized, false);
    assert.equal(savedProfile.avatarUrl, googleUrl);

    // Explicit web photo upload marks avatarCustomized=true and overrides Google photo
    const uploadedState = resolveProfileAvatarSaveState({
      currentAvatarUrl: googleUrl,
      currentGooglePhotoUrl: googleUrl,
      currentAvatarCustomized: false,
      incomingAvatarUrl: customUrl,
      incomingAvatarCustomized: true,
    });
    assert.equal(uploadedState.avatarCustomized, true);
    assert.equal(uploadedState.avatarUrl, customUrl);
    assert.equal(resolveEffectiveAvatarUrl(uploadedState), customUrl);

    // Removing a custom web photo restores Google account default photo (or empty when none exists)
    const removedState = resolveProfileAvatarSaveState({
      currentAvatarUrl: customUrl,
      currentGooglePhotoUrl: googleUrl,
      currentAvatarCustomized: true,
      incomingAvatarUrl: '',
      incomingAvatarCustomized: false,
    });
    assert.equal(removedState.avatarCustomized, false);
    assert.equal(resolveEffectiveAvatarUrl(removedState), googleUrl);

    const removedNoGoogle = resolveProfileAvatarSaveState({
      currentAvatarUrl: customUrl,
      currentGooglePhotoUrl: '',
      currentAvatarCustomized: true,
      incomingAvatarUrl: '',
      incomingAvatarCustomized: true,
    });
    assert.equal(removedNoGoogle.avatarCustomized, false);
    assert.equal(resolveEffectiveAvatarUrl(removedNoGoogle), '');

    // Reverting to Google photo clears avatarCustomized
    const revertedState = resolveProfileAvatarSaveState({
      currentAvatarUrl: customUrl,
      currentGooglePhotoUrl: googleUrl,
      currentAvatarCustomized: true,
      incomingAvatarUrl: googleUrl,
      incomingAvatarCustomized: false,
    });
    assert.equal(revertedState.avatarCustomized, false);
    assert.equal(resolveEffectiveAvatarUrl(revertedState), googleUrl);

    // Fresh OAuth fallback overrides stale Firebase Auth photoURL when preferFallback is enabled
    const freshOAuthUrl = 'https://lh3.googleusercontent.com/a/fresh-token=s96-c';
    assert.equal(
      extractGooglePhotoUrl(
        { photoURL: googleUrl, providerData: [] },
        freshOAuthUrl,
        { preferFallback: true }
      ),
      freshOAuthUrl
    );
    assert.equal(
      resolveEffectiveAvatarUrl(
        { avatarUrl: googleUrl, googlePhotoUrl: googleUrl, avatarCustomized: false },
        freshOAuthUrl
      ),
      freshOAuthUrl
    );

    // Google CDN variant fallback candidates handle rate-limited or broken size suffixes
    assert.equal(isGoogleHostedPhotoUrl(freshOAuthUrl), true);
    assert.equal(isGoogleHostedPhotoUrl(customUrl), false);
    const variants = buildGooglePhotoVariants(freshOAuthUrl);
    assert.equal(variants[0], freshOAuthUrl);
    assert.ok(variants.includes('https://lh3.googleusercontent.com/a/fresh-token=s256-c'));
    assert.ok(variants.includes('https://lh3.googleusercontent.com/a/fresh-token'));
    const candidates = buildAvatarSrcCandidates(freshOAuthUrl, customUrl);
    assert.ok(candidates.includes(freshOAuthUrl));
    assert.ok(candidates.includes(customUrl));
  });
});
