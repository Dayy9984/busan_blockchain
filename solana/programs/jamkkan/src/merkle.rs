use anchor_lang::solana_program::hash::hashv;

/// 잎 = sha256(sha256(anonId) || epoch u64 BE || points u64 BE).
/// 호출자는 anon_hash = sha256(anonId)만 넘긴다. 원문 식별자는 거래에 없다.
pub fn leaf(anon_hash: &[u8; 32], epoch: u64, points: u64) -> [u8; 32] {
    let epoch_b = epoch.to_be_bytes();
    let points_b = points.to_be_bytes();
    hashv(&[anon_hash, &epoch_b, &points_b]).to_bytes()
}

/// 부모 = sha256(바이트 순으로 정렬한 두 자식). 증명은 형제 해시만 있으면 된다.
pub fn verify(leaf_hash: [u8; 32], proof: &[[u8; 32]], root: [u8; 32]) -> bool {
    let mut cur = leaf_hash;
    for sib in proof {
        let (left, right) = if cur <= *sib { (cur, *sib) } else { (*sib, cur) };
        cur = hashv(&[&left, &right]).to_bytes();
    }
    cur == root
}
