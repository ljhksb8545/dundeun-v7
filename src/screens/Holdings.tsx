// ② 내 종목. S6-2에서 완성한다.
export default function Holdings({ parts }: { parts: string[] }) {
  return (
    <section data-screen="holdings" data-sub={parts.join("/")}>
      <div className="card"><h2>내 종목</h2><p className="lead">엑셀 올리기부터 해 보세요.</p></div>
    </section>
  );
}
