// Open a direct chat with a marketplace seller — reusing the conversation if the
// two of you already have one, so tapping Contact twice doesn't leave two rooms.
//
// Contact used to be a toast ("Contact the seller via chat") on the detail page
// and a button with no handler on the list card. This uses the chat endpoints
// that already exist (GET/POST /chat/rooms), so it works without a backend change.
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import { getCurrentUser } from './currentUser';

export const sellerDisplayName = (seller) => {
  if (!seller) return '';
  if (typeof seller === 'string') return seller;
  return `${seller.firstName || ''} ${seller.lastName || ''}`.trim();
};

export async function openSellerChat(navigation, { sellerId, seller, title }) {
  const id = sellerId || (seller && typeof seller === 'object' ? seller.id : null);
  if (!id) { showToast('Seller details aren’t available for this listing', 'error'); return false; }
  const me = getCurrentUser();
  if (me?.id && me.id === id) { showToast('This is your own listing', 'info'); return false; }

  const name = sellerDisplayName(seller) || 'Seller';
  const rooms = await legendsApi.getChatRooms();
  // Without the list we can't tell whether a chat already exists — creating one
  // blind would leave a duplicate room every time the network hiccuped.
  if (!rooms.success) { showToast(rooms.error || 'Couldn’t reach chat — try again', 'error'); return false; }
  const existing = (rooms.data || []).find((r) => {
    const members = (r.members || []).map((m) => m.userId);
    return r.type === 'direct' && members.length === 2 && members.includes(id);
  });
  let roomId = existing?.id;
  if (!roomId) {
    const res = await legendsApi.createChatRoom(title || name, 'direct', [id]);
    if (!res.success || !res.data?.id) { showToast(res.error || 'Couldn’t start the chat — try again', 'error'); return false; }
    roomId = res.data.id;
  }
  navigation.navigate('Chat', { chatId: roomId, chatName: name, chatType: 'direct' });
  return true;
}
