// 사진 인식(선택 기능, S7에서 완성): 잔고 화면 캡처 → Anthropic API로 표 읽기 → 확인 화면을 거쳐 저장.
import type { ImportRow } from "../importers/table";

export default function PhotoImport({ onRows }: { onRows: (rows: ImportRow[]) => void }) {
  void onRows;
  return <p className="lead">사진 인식은 준비 중이에요.</p>;
}
