// ① 내 목표(첫 화면). S6-1에서 완성한다.
export default function Goal() {
  return (
    <section aria-labelledby="goal-title" data-screen="goal">
      <div className="card">
        <h2 id="goal-title">퇴직 후 예상 세후 월 수령액</h2>
        <p className="lead">종목을 넣으면 계산해요.</p>
      </div>
    </section>
  );
}
