// Danh sách BB đã tải: lưu trong storage.local, tự xóa mục cũ hơn số ngày đã chọn
const BB_DEFAULT_DAYS = 2;
function bbKeep(list, days) {          // 2 ngày = hôm nay và hôm qua
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return list.filter(x => x.time >= from.getTime());
}
async function bbLoad() {
  const { bbList = [], bbDays = BB_DEFAULT_DAYS } = await chrome.storage.local.get(['bbList', 'bbDays']);
  return { list: bbKeep(bbList, bbDays), days: bbDays };
}
