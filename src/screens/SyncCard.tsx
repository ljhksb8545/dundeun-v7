// 구글 드라이브 동기화(S8에서 완성)
import { Card } from "../components/ui";

export default function SyncCard() {
  return (
    <Card title="기기끼리 동기화(구글 드라이브)" testId="sync-card">
      <p className="lead">설정 전이에요. 연결하면 휴대폰·PC가 같은 데이터를 써요.</p>
    </Card>
  );
}
