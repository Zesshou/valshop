import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, Image, FlatList, TouchableOpacity, ActivityIndicator,
  StatusBar, TextInput, StyleSheet, Modal, ScrollView,
} from 'react-native';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

const SHARD = 'eu'; // na, ap, kr
const LOGIN_URL =
  'https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod' +
  '&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token' +
  '&scope=account%20openid&nonce=1';
const VP = '85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741';
const RAD = 'e59aa87c-4cbf-517a-5983-6e81511be9b7';
const KC = '85ca954a-41f2-ce94-9b45-8ca3dd39a00d';
const SKIN_LEVEL_TYPE = 'e7c63390-eda7-46e0-bb7a-a6abdacd2433';
const TIERS = ['Select', 'Deluxe', 'Premium', 'Exclusive', 'Ultra'];

const C = {
  bg: '#0F1923', card: '#1B2733', card2: '#233342', red: '#FF4655',
  text: '#ECE8E1', muted: '#8B97A3', green: '#3DDC97', gold: '#F5C451',
};

const J = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`${r.status} ${url}\n${await r.text()}`);
  return r.json();
};

async function loadShop(token) {
  const auth = { Authorization: `Bearer ${token}` };
  const ent = (await J('https://entitlements.auth.riotgames.com/api/token/v1', {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}',
  })).entitlements_token;
  const puuid = (await J('https://auth.riotgames.com/userinfo', { headers: auth })).sub;
  const ver = (await J('https://valorant-api.com/v1/version')).data.riotClientVersion;
  const platform = btoa(JSON.stringify({
    platformType: 'PC', platformOS: 'Windows',
    platformOSVersion: '10.0.19042.1.256.64bit', platformChipset: 'Unknown',
  }));
  const hdrs = {
    ...auth, 'Content-Type': 'application/json',
    'X-Riot-Entitlements-JWT': ent,
    'X-Riot-ClientPlatform': platform,
    'X-Riot-ClientVersion': ver,
  };
  const pd = `https://pd.${SHARD}.a.pvp.net`;

  const [store, wallet, owned, skinsRes, tiersRes, vpRes] = await Promise.all([
    J(`${pd}/store/v3/storefront/${puuid}`, { method: 'POST', headers: hdrs, body: '{}' }),
    J(`${pd}/store/v1/wallet/${puuid}`, { headers: hdrs }).catch(() => null),
    J(`${pd}/store/v1/entitlements/${puuid}/${SKIN_LEVEL_TYPE}`, { headers: hdrs }).catch(() => null),
    J('https://valorant-api.com/v1/weapons/skins'),
    J('https://valorant-api.com/v1/contenttiers'),
    J(`https://valorant-api.com/v1/currencies/${VP}`),
  ]);

  const tiers = {};
  tiersRes.data.forEach((t) => {
    tiers[t.uuid] = { name: t.devName, color: '#' + (t.highlightColor || 'ffffffff').slice(0, 6) };
  });

  const levelMap = {};
  const bases = [];
  skinsRes.data.forEach((s) => {
    const base = {
      id: s.uuid,
      name: s.displayName,
      icon: s.displayIcon || s.levels?.[0]?.displayIcon || s.chromas?.[0]?.fullRender,
      tier: tiers[s.contentTierUuid],
      swatches: (s.chromas || []).map((c) => c.swatch).filter(Boolean).slice(0, 8),
      hidden: s.displayName.startsWith('Standard') || s.displayName.startsWith('Random'),
    };
    s.levels.forEach((l) => { levelMap[l.uuid] = base; });
    bases.push(base);
  });

  /* lol */

  const ownedIds = new Set((owned?.Entitlements || []).map((e) => levelMap[e.ItemID]?.id));
  bases.forEach((b) => { b.owned = ownedIds.has(b.id); });
  const all = bases.filter((b) => !b.hidden).sort((a, b) => a.name.localeCompare(b.name));

  const now = Date.now();
  const daily = (store.SkinsPanelLayout?.SingleItemStoreOffers || []).map((o) => ({
    ...levelMap[o.Rewards[0].ItemID], price: o.Cost?.[VP],
  }));
  const dailyEnd = now + (store.SkinsPanelLayout?.SingleItemOffersRemainingDurationInSeconds || 0) * 1000;

  const night = store.BonusStore
    ? store.BonusStore.BonusStoreOffers.map((b) => ({
        ...levelMap[b.Offer.Rewards[0].ItemID],
        price: b.DiscountCosts?.[VP], oldPrice: b.Offer.Cost?.[VP], percent: b.DiscountPercent,
      }))
    : null;
  const nightEnd = store.BonusStore
    ? now + store.BonusStore.BonusStoreRemainingDurationInSeconds * 1000
    : null;

  return {
    daily, dailyEnd, night, nightEnd, all,
    vpIcon: vpRes.data.displayIcon,
    hasOwned: !!owned,
    ownedCount: all.filter((x) => x.owned).length,
    wallet: wallet ? {
      vp: wallet.Balances?.[VP] ?? 0, rad: wallet.Balances?.[RAD] ?? 0, kc: wallet.Balances?.[KC] ?? 0,
    } : null,
  };
}

function useCountdown(end) {
  const [left, setLeft] = useState(end ? end - Date.now() : 0);
  useEffect(() => {
    if (!end) return;
    const t = setInterval(() => setLeft(end - Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  if (!end) return '';
  const s = Math.max(0, Math.floor(left / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return (d ? `${d}d ` : '') + `${p(h)}:${p(m)}:${p(sec)}`;
}

const Price = ({ value, vpIcon, color = C.text, size = 16 }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    {vpIcon ? <Image source={{ uri: vpIcon }} style={{ width: size, height: size, marginRight: 4 }} /> : null}
    <Text style={{ color, fontWeight: '700', fontSize: size }}>{value}</Text>
  </View>
);

const ShopCard = ({ item, vpIcon, wished, onPress }) => {
  const tc = item.tier?.color || C.muted;
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress}
      style={[s.card, { borderLeftColor: tc }, wished && { borderWidth: 2, borderColor: C.gold }]}>
      {item.percent ? <View style={s.badge}><Text style={s.badgeText}>-{item.percent}%</Text></View> : null}
      <Image source={{ uri: item.icon }} style={s.cardImg} resizeMode="contain" />
      <Text style={s.name} numberOfLines={1}>{wished ? '★ ' : ''}{item.name}</Text>
      <View style={s.priceRow}>
        <Price value={item.price} vpIcon={vpIcon} color={item.oldPrice ? C.green : C.text} />
        {item.oldPrice ? <Text style={s.oldPrice}>{item.oldPrice}</Text> : null}
        <View style={{ flex: 1 }} />
        {item.owned ? <Text style={{ color: C.green, fontWeight: '800', marginRight: 8 }}>OWNED</Text> : null}
        {item.tier ? <View style={[s.dot, { backgroundColor: tc }]} /> : null}
      </View>
    </TouchableOpacity>
  );
};

const GridCard = ({ item, wished, onPress }) => (
  <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={s.gridCard}>
    <View style={[s.gridBar, { backgroundColor: item.tier?.color || C.muted }]} />
    {item.owned ? <Text style={s.check}>✓</Text> : null}
    {wished ? <Text style={s.star}>★</Text> : null}
    <Image source={{ uri: item.icon }} style={s.gridImg} resizeMode="contain" />
    <Text style={s.gridName} numberOfLines={2}>{item.name}</Text>
  </TouchableOpacity>
);

const Chip = ({ label, active, onPress }) => (
  <TouchableOpacity onPress={onPress} style={[s.chip, active && s.chipOn]}>
    <Text style={[s.chipText, active && { color: '#fff' }]}>{label}</Text>
  </TouchableOpacity>
);

const Center = ({ children }) => (
  <View style={[s.screen, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>{children}</View>
);

  function Main() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('daily');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [query, setQuery] = useState('');
  const [session, setSession] = useState(0);
  const [filter, setFilter] = useState('all');
  const [wish, setWish] = useState([]);
  const [sel, setSel] = useState(null);

  const dailyTimer = useCountdown(data?.dailyEnd);
  const nightTimer = useCountdown(data?.nightEnd);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    AsyncStorage.getItem('wish').then((v) => { if (v) setWish(JSON.parse(v)); }).catch(() => {});
  }, []);

  const toggleWish = (id) => {
    const n = wish.includes(id) ? wish.filter((x) => x !== id) : [...wish, id];
    setWish(n);
    AsyncStorage.setItem('wish', JSON.stringify(n)).catch(() => {});
  };

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.all.filter((x) => {
      if (q && !x.name.toLowerCase().includes(q)) return false;
      if (filter === 'owned') return x.owned;
      if (filter === 'missing') return !x.owned;
      if (filter === 'wish') return wish.includes(x.id);
      if (TIERS.includes(filter)) return x.tier?.name === filter;
      return true;
    });
  }, [data, query, filter, wish]);

  const onNav = async (st) => {
    const m = /access_token=([^&]+)/.exec(st.url);
    if (m && !loggedIn) {
      setLoggedIn(true); setBusy(true);
      try { setData(await loadShop(m[1])); } catch (e) { setErr(String(e)); }
      setBusy(false);
    }
  };

  const reset = () => { setData(null); setErr(null); setLoggedIn(false); setSession((n) => n + 1); };
  const top = insets.top || StatusBar.currentHeight || 24;

  if (!loggedIn) {
    return (
      <View style={[s.screen, { paddingTop: top }]}>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <WebView key={session} source={{ uri: LOGIN_URL }} onNavigationStateChange={onNav} />
      </View>
    );
  }
  if (busy) {
    return (
      <Center>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <ActivityIndicator size="large" color={C.red} />
        <Text style={{ color: C.muted, marginTop: 14 }}>Loading your shop...</Text>
      </Center>
    );
  }
  if (err) {
    return (
      <Center>
        <Text selectable style={{ color: C.text, marginBottom: 20 }}>{err}</Text>
        <TouchableOpacity style={s.btn} onPress={reset}><Text style={s.btnText}>TRY AGAIN</Text></TouchableOpacity>
      </Center>
    );
  }

  const tabs = [['night', 'NIGHT MARKET'], ['daily', 'DAILY SHOP'], ['all', 'COLLECTION']];
  const timer = tab === 'daily' ? dailyTimer : tab === 'night' ? nightTimer : '';
  const shopList = tab === 'night' ? data.night : data.daily;
  const total = (shopList || []).reduce((a, x) => a + (x.price || 0), 0);
  const hits = (shopList || []).filter((x) => wish.includes(x.id));
  const random = () => filtered.length && setSel(filtered[Math.floor(Math.random() * filtered.length)]);

  const chips = [
    ['all', 'ALL'],
    ...(data.hasOwned ? [['owned', 'OWNED'], ['missing', 'NOT OWNED']] : []),
    ['wish', '★ WISHLIST'],
    ...TIERS.map((t) => [t, t.toUpperCase()]),
  ];

  return (
    <View style={[s.screen, { paddingTop: top }]}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      <View style={s.header}>
        <View>
          <Text style={s.title}>{tabs.find((t) => t[0] === tab)[1]}</Text>
          {tab === 'all' ? (
            <Text style={s.sub}>
              {data.hasOwned ? `You own ${data.ownedCount} / ${data.all.length} skins` : `${filtered.length} skins`}
            </Text>
          ) : tab === 'night' && !data.night ? null : (
            <Text style={s.sub}>Resets in <Text style={{ color: C.red }}>{timer}</Text></Text>
          )}
        </View>
        <TouchableOpacity onPress={reset} style={s.refresh}>
          <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>RELOGIN</Text>
        </TouchableOpacity>
      </View>

      {data.wallet ? (
        <View style={s.wallet}>
          <Price value={data.wallet.vp} vpIcon={data.vpIcon} size={14} />
          <Text style={s.walletTxt}>RAD {data.wallet.rad}</Text>
          <Text style={s.walletTxt}>KC {data.wallet.kc}</Text>
        </View>
      ) : null}

      {tab === 'all' ? (
        <>
          <TextInput
            style={s.search} placeholder="Search skins..." placeholderTextColor={C.muted}
            value={query} onChangeText={setQuery}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, marginBottom: 6 }} contentContainerStyle={{ paddingHorizontal: 10 }}>
            {chips.map(([k, l]) => <Chip key={k} label={l} active={filter === k} onPress={() => setFilter(k)} />)}
            <Chip label="RANDOM" onPress={random} />
          </ScrollView>
          <FlatList
            key="grid" data={filtered} numColumns={2}
            keyExtractor={(x) => x.id}
            columnWrapperStyle={{ paddingHorizontal: 10 }}
            renderItem={({ item }) => (
              <GridCard item={item} wished={wish.includes(item.id)} onPress={() => setSel(item)} />
            )}
            initialNumToRender={12} windowSize={7}
          />
        </>
      ) : shopList ? (
        <FlatList
          key="list" data={shopList}
          keyExtractor={(_, i) => String(i)}
          contentContainerStyle={{ padding: 12 }}
          refreshing={false} onRefresh={reset}
          ListHeaderComponent={
            <View style={{ marginBottom: 10 }}>
              {hits.map((h) => (
                <Text key={h.id} style={s.banner}>★ On your wishlist: {h.name}</Text>
              ))}
              <Text style={s.total}>Buy everything: {total} VP</Text>
            </View>
          }
          renderItem={({ item }) => (
            <ShopCard item={item} vpIcon={data.vpIcon} wished={wish.includes(item.id)} onPress={() => setSel(item)} />
          )}
        />
      ) : (
        <Center>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>No Night Market right now</Text>
          <Text style={{ color: C.muted, marginTop: 6 }}>Check back when it's live.</Text>
        </Center>
      )}

      <View style={[s.tabBar, { paddingBottom: insets.bottom + 6 }]}>
        {tabs.map(([k, l]) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={s.tab}>
            <Text style={[s.tabText, tab === k && { color: C.text }]}>{l}</Text>
            <View style={[s.tabLine, tab === k && { backgroundColor: C.red }]} />
          </TouchableOpacity>
        ))}
      </View>

      <Modal visible={!!sel} transparent animationType="slide" onRequestClose={() => setSel(null)}>
        <View style={s.modalBg}>
          {sel ? (
            <View style={[s.modal, { borderTopColor: sel.tier?.color || C.muted, paddingBottom: 20 + insets.bottom }]}>
              <Image source={{ uri: sel.icon }} style={{ width: '100%', height: 140 }} resizeMode="contain" />
              <Text style={s.modalName}>{sel.name}</Text>
              <Text style={{ color: sel.tier?.color || C.muted, fontWeight: '800', marginBottom: 6 }}>
                {sel.tier?.name?.toUpperCase() || 'NO TIER'}
                <Text style={{ color: sel.owned ? C.green : C.muted }}>
                  {data.hasOwned ? (sel.owned ? '  ·  OWNED' : '  ·  NOT OWNED') : ''}
                </Text>
              </Text>
              {sel.price != null ? (
                <View style={{ marginBottom: 8 }}>
                  <Price value={sel.price} vpIcon={data.vpIcon} size={18} />
                </View>
              ) : null}
              {sel.swatches?.length ? (
                <View style={{ flexDirection: 'row', marginBottom: 12 }}>
                  {sel.swatches.map((u, i) => (
                    <Image key={i} source={{ uri: u }} style={s.swatch} />
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row' }}>
                <TouchableOpacity style={[s.btn, { flex: 1, marginRight: 8, backgroundColor: wish.includes(sel.id) ? C.gold : C.card2 }]}
                  onPress={() => toggleWish(sel.id)}>
                  <Text style={[s.btnText, { textAlign: 'center', color: wish.includes(sel.id) ? '#000' : '#fff' }]}>
                    {wish.includes(sel.id) ? '★ WISHLISTED' : '☆ WISHLIST'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { flex: 1 }]} onPress={() => setSel(null)}>
                  <Text style={[s.btnText, { textAlign: 'center' }]}>CLOSE</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  title: { color: C.text, fontSize: 22, fontWeight: '900', letterSpacing: 1.5 },
  sub: { color: C.muted, marginTop: 2, fontSize: 13 },
  refresh: { backgroundColor: C.card2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  wallet: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  walletTxt: { color: C.muted, fontWeight: '700', fontSize: 14, marginLeft: 16 },
  card: { backgroundColor: C.card, borderRadius: 10, padding: 14, marginBottom: 12, borderLeftWidth: 4, overflow: 'hidden' },
  cardImg: { width: '100%', height: 90, marginBottom: 8 },
  name: { color: C.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'center' },
  oldPrice: { color: C.muted, textDecorationLine: 'line-through', marginLeft: 10, fontSize: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  badge: { position: 'absolute', top: 10, right: 10, backgroundColor: C.red, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4, zIndex: 2 },
  badgeText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  banner: { backgroundColor: C.gold, color: '#000', fontWeight: '800', padding: 10, borderRadius: 8, marginBottom: 8 },
  total: { color: C.muted, fontWeight: '700' },
  search: { backgroundColor: C.card, color: C.text, marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  chip: { backgroundColor: C.card2, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, marginRight: 8 },
  chipOn: { backgroundColor: C.red },
  chipText: { color: C.muted, fontWeight: '800', fontSize: 12 },
  gridCard: { flex: 1, backgroundColor: C.card, margin: 4, borderRadius: 8, padding: 10, overflow: 'hidden' },
  gridBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  gridImg: { width: '100%', height: 64, marginVertical: 6 },
  gridName: { color: C.text, fontSize: 12, fontWeight: '600', minHeight: 30 },
  check: { position: 'absolute', top: 6, right: 8, color: C.green, fontWeight: '900', zIndex: 2 },
  star: { position: 'absolute', top: 6, left: 8, color: C.gold, fontWeight: '900', zIndex: 2 },
  tabBar: { flexDirection: 'row', backgroundColor: C.card, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', paddingTop: 14 },
  tabText: { color: C.muted, fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  tabLine: { height: 3, width: 28, marginTop: 8, borderRadius: 2, backgroundColor: 'transparent' },
  btn: { backgroundColor: C.red, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 6 },
  btnText: { color: '#fff', fontWeight: '900', letterSpacing: 1 },
  modalBg: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  modal: { backgroundColor: C.card, padding: 20, borderTopWidth: 4, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  modalName: { color: C.text, fontSize: 22, fontWeight: '900', marginTop: 8 },
  swatch: { width: 32, height: 32, borderRadius: 16, marginRight: 8 },
});