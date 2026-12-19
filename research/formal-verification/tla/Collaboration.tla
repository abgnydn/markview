---- MODULE Collaboration ----
EXTENDS Naturals, FiniteSets
CONSTANTS Peers, Updates, Room, Owner
CONSTANTS p1, p2, p3, u1, u2, u3
RoomMapping == [p \in Peers |-> IF p = p3 THEN 2 ELSE 1]
OwnerMapping == [u \in Updates |-> IF u = u1 THEN p1 ELSE IF u = u2 THEN p2 ELSE p3]
VARIABLES known, online, issued
vars == <<known, online, issued>>
Init == /\ known = [p \in Peers |-> {}]
        /\ online = Peers
        /\ issued = {}
Edit(p,u) == /\ Owner[u] = p /\ u \notin issued
             /\ issued' = issued \cup {u}
             /\ known' = [known EXCEPT ![p] = @ \cup {u}]
             /\ UNCHANGED online
Deliver(p,q,u) == /\ p \in online /\ q \in online
                  /\ Room[p] = Room[q] /\ u \in known[p]
                  /\ known' = [known EXCEPT ![q] = @ \cup {u}]
                  /\ UNCHANGED <<online, issued>>
Disconnect(p) == /\ p \in online /\ online' = online \ {p}
                 /\ UNCHANGED <<known, issued>>
Reconnect(p) == /\ p \notin online /\ online' = online \cup {p}
                /\ UNCHANGED <<known, issued>>
Next == \/ \E p \in Peers, u \in Updates : Edit(p,u)
        \/ \E p,q \in Peers, u \in Updates : Deliver(p,q,u)
        \/ \E p \in Peers : Disconnect(p) \/ Reconnect(p)
Spec == Init /\ [][Next]_vars
TypeOK == /\ known \in [Peers -> SUBSET Updates]
          /\ online \subseteq Peers /\ issued \subseteq Updates
NoInventedUpdates == \A p \in Peers : known[p] \subseteq issued
RoomIsolation == \A p \in Peers : \A u \in known[p] : Room[p] = Room[Owner[u]]
LocalDurability == \A u \in issued : u \in known[Owner[u]]
MonotonicKnowledge == [][\A p \in Peers : known[p] \subseteq known'[p]]_vars
====