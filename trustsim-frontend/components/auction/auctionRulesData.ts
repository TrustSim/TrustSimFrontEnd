export type AuctionRuleSectionId =
  | "deposit"
  | "types"
  | "bidding"
  | "margin"
  | "settlement"
  | "post";

export interface AuctionRuleChapterMeta {
  id: AuctionRuleSectionId;
  num: string;
  shortTitle: string;
  title: string;
  subtitle: string;
  searchKeywords: string;
}

export const AUCTION_RULE_CHAPTERS: AuctionRuleChapterMeta[] = [
  {
    id: "deposit",
    num: "01",
    shortTitle: "Điều kiện & đặt cọc",
    title: "Điều kiện tham gia & đặt cọc trước giờ mở phiên",
    subtitle:
      "Cổng đăng ký chỉ mở trước khi phiên bắt đầu nhằm đảm bảo công bằng cho mọi người tham gia.",
    searchKeywords:
      "điều kiện mã pin chữ ký số đặt cọc trước phiên sắp mở đóng băng tạm khóa nạp rút ví hoàn cọc trùng lịch người bán cam kết 10%",
  },
  {
    id: "types",
    num: "02",
    shortTitle: "Hai kiểu đấu giá",
    title: "Phân biệt đấu giá tăng dần và đấu giá giảm dần",
    subtitle:
      "Mỗi phiên hiển thị rõ hình thức ngay trên thẻ SIM để bạn chọn chiến lược phù hợp.",
    searchKeywords:
      "kiểu anh tăng dần kiểu hà lan giảm dần mua ngay giá sàn thấp nhất chu kỳ hạ giá người về nhì á quân so sánh",
  },
  {
    id: "bidding",
    num: "03",
    shortTitle: "Quy tắc trả giá",
    title: "Luật trả giá hợp lệ & tự động bù giờ phút chót",
    subtitle:
      "Mọi lệnh trả giá được hệ thống kiểm tra tức thì để tránh nhập nhầm và chống cướp giá ở giây cuối.",
    searchKeywords:
      "trả giá bước giá tối thiểu mức tăng tối đa 10 lần tự vượt giá chính mình không rút lệnh bù giờ phút chót gia hạn 30 giây 3 lần",
  },
  {
    id: "margin",
    num: "04",
    shortTitle: "Ký quỹ lũy tiến 10%",
    title: "Ký quỹ lũy tiến & yêu cầu số dư ví tối thiểu 10%",
    subtitle:
      "Giúp đảm bảo người đặt giá cao luôn có đủ năng lực tài chính thực sự.",
    searchKeywords:
      "ký quỹ lũy tiến 10% ví nhỏ hơn không đủ tiền đặt giá tính thử ước tính số dư khả dụng cọc ban đầu từ chối lệnh",
  },
  {
    id: "settlement",
    num: "05",
    shortTitle: "Thiếu tiền & Á quân",
    title: "Xử lý thiếu tiền, bỏ mua, gian lận & quyền Người về nhì",
    subtitle:
      "Toàn bộ quy trình minh bạch sau khi phiên kết thúc nếu phát sinh sự cố thanh toán hoặc gian lận.",
    searchKeywords:
      "thiếu tiền thanh toán 24 giờ bỏ mua phạt cọc 50/50 gian lận mồi giá ảo 1,5 lần 150% người về nhì á quân người bán duyệt từ chối hoàn cọc hủy phiên khóa quyền",
  },
  {
    id: "post",
    num: "06",
    shortTitle: "Hợp đồng & sang tên",
    title: "Hoàn tất hợp đồng điện tử & sang tên chính chủ",
    subtitle:
      "Tiền mua SIM được giữ an toàn ở tài khoản trung gian cho đến khi SIM chính thức đứng tên bạn.",
    searchKeywords:
      "hậu đấu giá hợp đồng điện tử vnpt smartca ký số 24 giờ sang tên cửa hàng nhà mạng 7 ngày biên nhận giải ngân chính chủ",
  },
];

export const AUCTION_TYPE_COMPARISON: Array<{
  criterion: string;
  english: string;
  dutch: string;
}> = [
  {
    criterion: "Đặt cọc trước khi mở phiên",
    english: "Bắt buộc",
    dutch: "Bắt buộc",
  },
  {
    criterion: "Thao tác trong phiên",
    english: "Trả giá tăng dần nhiều lượt",
    dutch: "Canh mức giá phù hợp và bấm Mua ngay",
  },
  {
    criterion: "Tự động bù giờ phút chót",
    english: "Có (tối đa 3 lần mỗi người)",
    dutch: "Không áp dụng",
  },
  {
    criterion: "Chuyển quyền cho Người về nhì",
    english: "Có (khi đạt đủ 3 điều kiện)",
    dutch: "Không áp dụng",
  },
];

export const BIDDING_PRINCIPLES: Array<{
  num: string;
  title: string;
  description: string;
}> = [
  {
    num: "Nguyên tắc 01",
    title: "Đáp ứng bước giá tối thiểu",
    description:
      "Mức giá mới phải lớn hơn hoặc bằng Giá hiện tại + Bước giá tối thiểu của phiên (ví dụ tăng ít nhất 100.000 ₫ hoặc 500.000 ₫).",
  },
  {
    num: "Nguyên tắc 02",
    title: "Giới hạn mức tăng tối đa mỗi lượt",
    description:
      "Một lần trả giá không vượt quá 10 lần bước giá (hoặc hệ số riêng của phiên) để tránh bấm nhầm dư số 0 hoặc đẩy giá đột biến.",
  },
  {
    num: "Nguyên tắc 03",
    title: "Không tự nâng giá của chính mình",
    description:
      "Khi bạn đang là người dẫn đầu cao nhất, hệ thống tạm chặn không cho đặt đè lên chính mình cho đến khi có người khác vượt qua.",
  },
  {
    num: "Nguyên tắc 04",
    title: "Lệnh đã xác nhận không thể rút lại",
    description:
      "Mỗi lệnh hợp lệ sẽ cập nhật giá ngay lập tức và gắn liền với trách nhiệm mua nếu bạn thắng phiên — hãy kiểm tra kỹ trước khi bấm.",
  },
];

function normalizeVietnamese(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export function matchesRuleSearch(
  chapter: AuctionRuleChapterMeta,
  rawQuery: string
): boolean {
  const query = normalizeVietnamese(rawQuery.trim());
  if (!query) return true;
  const haystack = normalizeVietnamese(
    `${chapter.title} ${chapter.subtitle} ${chapter.shortTitle} ${chapter.searchKeywords}`
  );
  return haystack.includes(query);
}
