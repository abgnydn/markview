---- MODULE Editor ----
EXTENDS Naturals, TLC
CONSTANT MaxRevision
VARIABLES revision, saved, document
vars == <<revision, saved, document>>
Init == /\ revision = 0 /\ saved = 0 /\ document = 1
Edit == /\ revision < MaxRevision /\ revision' = revision + 1 /\ UNCHANGED <<saved, document>>
Save == /\ saved' = revision /\ UNCHANGED <<revision, document>>
Navigate == /\ saved = revision /\ document' = 3 - document /\ revision' = 0 /\ saved' = 0
Next == Edit \/ Save \/ Navigate
Spec == Init /\ [][Next]_vars
TypeOK == /\ revision \in 0..MaxRevision /\ saved \in 0..MaxRevision /\ document \in {1, 2}
SavedNotAhead == saved <= revision
NoDirtyNavigation == [][document' # document => saved = revision]_vars
====