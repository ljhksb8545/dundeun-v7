// ③ 찾아보기. S6-3에서 완성한다.
export default function Explore({ parts }: { parts: string[] }) {
  return (
    <section data-screen="explore" data-sub={parts.join("/")}>
      <div className="card"><h2>포트폴리오 제안</h2><p className="lead">견딜 수 있는 손실 금액을 넣으면 3가지 안을 보여 드려요.</p></div>
    </section>
  );
}
