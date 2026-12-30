---- MODULE SchemePolicy ----
EXTENDS Naturals

VARIABLE code

ByteCodes == 0..255
AllowedCodes == {1, 2, 3}

\* Mirrors the branches of the Rattle prototype. The invariant uses the
\* allowed set independently so that TLC can check their agreement.
Classify(input) == IF input = 1 THEN 1
                   ELSE IF input = 2 THEN 1
                   ELSE IF input = 3 THEN 1
                   ELSE 0

Init == code \in ByteCodes
Next == UNCHANGED code
Spec == Init /\ [][Next]_code

TypeOK == code \in ByteCodes /\ Classify(code) \in {0, 1}
Soundness == Classify(code) = 1 => code \in AllowedCodes
Completeness == code \in AllowedCodes => Classify(code) = 1
====
