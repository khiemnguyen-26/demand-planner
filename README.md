# demand-planner

Công cụ demand planning tiếng Việt chạy ngay trong trình duyệt, không cần cài đặt và không gửi dữ liệu đi đâu.
Dùng trực tiếp tại https://khiemnguyen-26.github.io/demand-planner/ hoặc mở `index.html`.

| Trang | Làm gì |
|---|---|
| `index.html` | Dự báo bằng 7 mô hình (Naive, Seasonal naive, Moving average, Exponential smoothing, Holt, Winter, Croston-SBA), chấm điểm trên phần thử, FVA, tracking signal, mặt sai số 3D theo α và β |
| `inventory.html` | EOQ, safety stock, điểm đặt hàng, fill rate, mặt chi phí 3D theo lượng đặt và mức phục vụ, mô phỏng tồn kho |
| `abcxyz.html` | Phân nhóm ABC-XYZ, đường Pareto, gợi ý chính sách |

## Đối chiếu

`tests/cases.json` chứa các bài có đáp án in trong sách, kèm nguồn từng bài:

- Chopra, *Supply Chain Management: Strategy, Planning, and Operation*, chương 7, 11, 12 (gồm case Tahoe Salt).
- Arnold, *Introduction to Materials Management*, chương 8 đến 11.

Winter lệch khoảng 0,1% so với sách vì sách làm tròn hệ số mùa vụ còn hai chữ số.

## Giới hạn

- Mùa vụ dạng nhân, một chu kỳ. Chưa có khuyến mãi, lễ Tết, hàng mới hay nhiều kho.
- Khoảng dự báo là xấp xỉ, giả định sai số phân phối chuẩn.
- Phần tồn kho giả định nhu cầu phân phối chuẩn, theo dõi liên tục, khách chờ khi hết hàng.
- Gợi ý ABC-XYZ là quy tắc chung, không thay cho đánh giá của planner.

## Chạy test

```bash
node --test
```

Phần lớn code được viết với sự hỗ trợ của Claude.

## Góp ý

Mở issue mô tả tình huống thực tế bạn gặp, kèm số liệu ví dụ (đã bỏ thông tin công ty).
