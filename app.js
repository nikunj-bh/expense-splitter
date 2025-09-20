const { useState, useEffect } = React;
  function App() {
  const [peopleInput, setPeopleInput] = useState("");
  const [people, setPeople] = useState([]);

  const [expenses, setExpenses] = useState([]);
  const [showAddExpense, setShowAddExpense] = useState(false);

  const [expenseName, setExpenseName] = useState("");
  const [expenseTotal, setExpenseTotal] = useState("");
  const [includedPeople, setIncludedPeople] = useState([]);
  const [payers, setPayers] = useState([]); 

  const [selectedPerson, setSelectedPerson] = useState(null);
  const [editingExpenseIndex, setEditingExpenseIndex] = useState(null);

  useEffect(() => {
    const raw = localStorage.getItem("expense_splitter_v1");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        setPeople(parsed.people || []);
        setExpenses(parsed.expenses || []);
      } catch (e) {
        console.error("Failed to parse saved data", e);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(
      "expense_splitter_v1",
      JSON.stringify({ people, expenses })
    );
  }, [people, expenses]);

  function addPerson(e) {
    e.preventDefault();
    const name = peopleInput.trim();
    if (!name) return;
    if (people.includes(name)) {
      alert("Person already exists");
      return;
    }
    setPeople((p) => [...p, name]);
    setPeopleInput("");
  }

  function removePerson(name) {
    if (!confirm(`Remove ${name}? This will remove them from expenses.`)) return;
    setPeople((p) => p.filter((x) => x !== name));
    setExpenses((ex) =>
      ex
        .map((e) => {
          const inc = e.included.filter((n) => n !== name);
          const newPayers = e.payers.filter((pay) => pay.name !== name);
          const newCustom = { ...e.customShares };
          delete newCustom[name];
          return { ...e, included: inc, payers: newPayers, customShares: newCustom };
        })
        .filter((e) => e.included.length > 0)
    );
  }

  function resetExpenseForm() {
    setExpenseName("");
    setExpenseTotal("");
    setIncludedPeople(people.slice());
    setPayers([]);
    setEditingExpenseIndex(null);
  }

  function openAddExpense() {
    setShowAddExpense(true);
    resetExpenseForm();
    setIncludedPeople(people.slice());
  }

  function saveExpense(e) {
    e.preventDefault();
    if (!expenseName.trim()) return alert("Give a name to the expense");
    const total = parseFloat(expenseTotal);
    if (Number.isNaN(total) || total <= 0) return alert("Enter a valid amount");
    if (includedPeople.length === 0) return alert("Include at least one person");
    if (payers.length === 0) return alert("At least one payer is required");

    const sumPayers = payers.reduce((s, p) => s + Number(p.amount || 0), 0);
    if (Math.abs(sumPayers - total) > 0.01) {
      if (!confirm(`Total paid (${round(sumPayers)}) differs from total amount (${round(total)}). Continue?`)) return;
    }

    const per = total / includedPeople.length;
    const shares = {};
    includedPeople.forEach((name) => (shares[name] = round(per)));


    const expense = {
      id: Date.now() + Math.random(),
      name: expenseName.trim(),
      total: round(total),
      included: includedPeople.slice(),
      payers: payers.map((p) => ({ name: p.name, amount: round(Number(p.amount) || 0) })),
      shares,
    };

    if (editingExpenseIndex != null) {
      setExpenses((ex) => {
        const copy = [...ex];
        copy[editingExpenseIndex] = expense;
        return copy;
      });
    } else {
      setExpenses((ex) => [expense, ...ex]);
    }

    resetExpenseForm();
    setShowAddExpense(false);
  }

  function editExpense(idx) {
    const e = expenses[idx];
    setEditingExpenseIndex(idx);
    setExpenseName(e.name);
    setExpenseTotal(String(e.total));
    setIncludedPeople(e.included.slice());
    setPayers(e.payers.map((p) => ({ ...p })));
    setShowAddExpense(true);
  }

  function deleteExpense(idx) {
    if (!confirm("Delete this expense?")) return;
    setExpenses((ex) => ex.filter((_, i) => i !== idx));
  }

  function round(x) {
    return Math.round((x + Number.EPSILON) * 100) / 100;
  }

  function addPayer(name) {
    setPayers((p) => {
      if (p.find((x) => x.name === name)) return p;
      return [...p, { name, amount: "" }];
    });
  }
  function removePayer(name) {
    setPayers((p) => p.filter((x) => x.name !== name));
  }
  function setPayerAmount(name, amount) {
    setPayers((p) => p.map((x) => (x.name === name ? { ...x, amount } : x)));
  }

  function balancesForAll() {
    const map = {};
    people.forEach((name) => (map[name] = 0));
    expenses.forEach((exp) => {
      exp.payers.forEach((p) => {
        if (!map[p.name]) map[p.name] = 0;
        map[p.name] += Number(p.amount || 0);
      });
      Object.entries(exp.shares).forEach(([name, share]) => {
        if (!map[name]) map[name] = 0;
        map[name] -= Number(share || 0);
      });
    });
    
    Object.keys(map).forEach((k) => (map[k] = round(map[k] || 0)));
    return map;
  }

function produceSettlements() {
  const pairMap = {}; 

  expenses.forEach((exp) => {
    const totalPaid = exp.payers.reduce((s, p) => s + Number(p.amount || 0), 0);
    if (totalPaid <= 0) return;

    exp.included.forEach((participant) => {
      const share = Number(exp.shares[participant] || 0);
      if (!share || share <= 0) return;

      exp.payers.forEach((payer) => {
        const paid = Number(payer.amount || 0);
        if (paid <= 0) return;
        const amount = round((share * paid) / totalPaid);
        if (amount < 0.01) return;
        if (participant === payer.name) return; 

        const key = `${participant}__TO__${payer.name}`;
        pairMap[key] = (pairMap[key] || 0) + amount;
      });
    });
  });

  const names = Array.from(new Set([
    ...people,
    ...expenses.flatMap((e) => e.included || []),
  ]));

  const tx = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i], b = names[j];
      const ab = pairMap[`${a}__TO__${b}`] || 0;
      const ba = pairMap[`${b}__TO__${a}`] || 0;
      const net = round(ab - ba);
      if (net > 0.009) tx.push({ from: a, to: b, amount: net });
      else if (net < -0.009) tx.push({ from: b, to: a, amount: round(-net) });
    }
  }

  tx.sort((x, y) => y.amount - x.amount);
  return tx;
}


  function personViewTransactions(person) {
    const allTx = produceSettlements();
    const filtered = allTx.filter((t) => t.from === person || t.to === person);
    return filtered;
  }

  return (
    <div className="container">
      <div className="main-card">
        <header>
          <div className="header-content">
            <h1>Expense Splitter</h1>
            <div className="subtitle">Settle expenses with friends in just a few clicks</div>
          </div>
          <div className="pill muted-pill">
            People: {people.length}
          </div>
        </header>

        <div className="grid">
          <div>
            <section className="card section-card">
              <form onSubmit={addPerson} className="row">
                <input
                  type="text"
                  placeholder="Add person "
                  value={peopleInput}
                  onChange={(e) => setPeopleInput(e.target.value)}
                />
                <button type="submit" className="tiny">Add</button>
                <button
                  type="button"
                  className="ghost tiny"
                  onClick={() => {
                    const sample = ["Ravi", "Aisha", "Soham"];
                    setPeople(sample);
                    alert("Sample group added. Edit or remove names as needed.");
                  }}
                >
                  Add sample group
                </button>
              </form>

              <div className="people-list">
                {people.map((p) => (
                    <div key={p} className="pill person-pill">
                    <button className="name-btn" onClick={() => setSelectedPerson(p)}>
                        {p}
                    </button>
                    <span className="muted">{selectedPerson === p ? "(selected)" : ""}</span>
                    {/* Remove button right next to the name */}
                    <button
                        className="remove-btn"
                        onClick={() => removePerson(p)}
                        title={`Remove ${p}`}
                        style={{
                        marginLeft: "8px",
                        background: "transparent",
                        border: "none",
                        color: "var(--danger-color)",
                        cursor: "pointer",
                        fontWeight: "bold",
                        }}
                    >
                        ✕
                    </button>
    </div>
  ))}
</div>

            </section>

            <section className="card section-card">
              <div className="section-header">
                <h3>Expenses</h3>
                <div className="actions">
                  <button onClick={openAddExpense} className="tiny"><i className="fa-solid fa-plus"></i> Add expense</button>
                  <button
                    className="ghost tiny"
                    onClick={() => {
                      if (!confirm("Clear all data?")) return;
                      setPeople([]);
                      setExpenses([]);
                      localStorage.removeItem("expense_splitter_v1");
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>

              {showAddExpense && (
                <form className="card" onSubmit={saveExpense} style={{ marginTop: 10 }}>
                  <div className="form-group">
                    <input type="text" placeholder="Expense name (e.g., Dinner)" value={expenseName} onChange={(e) => setExpenseName(e.target.value)} />
                    <input type="number" step="0.01" placeholder="Total amount (e.g., 500)" value={expenseTotal} onChange={(e) => setExpenseTotal(e.target.value)} />
                  </div>

                  <div className="form-group">
                    <div className="small">Who participated?</div>
                    <div className="toggle-group">
                      {people.map((name) => {
                        const included = includedPeople.includes(name);
                        return (
                          <label key={name} className="toggle-label">
                            <input
                              type="checkbox"
                              checked={included}
                              onChange={(e) => {
                                if (e.target.checked) setIncludedPeople((s) => [...s, name]);
                                else setIncludedPeople((s) => s.filter((x) => x !== name));
                              }}
                            />
                            <span>{name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="form-group">
                    <div className="small">Payers</div>
                    <div className="payers-list">
                      {payers.map((p) => (
                        <div key={p.name} className="payer-item pill">
                          <div className="muted">{p.name}</div>
                          <input type="number" step="0.01" value={p.amount} style={{ width: 100 }} onChange={(e) => setPayerAmount(p.name, e.target.value)} />
                          <button className="ghost tiny" onClick={() => removePayer(p.name)}><i className="fa-solid fa-xmark"></i></button>
                        </div>
                      ))}
                      <select onChange={(e) => addPayer(e.target.value)} value="">
                        <option value="">+ Add payer</option>
                        {people.filter((n) => !payers.find((p) => p.name === n)).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  
                  <div className="form-actions">
                    <button type="submit" className="button">Save Expense</button>
                    <button type="button" className="ghost" onClick={() => { resetExpenseForm(); setShowAddExpense(false); }}>Cancel</button>
                  </div>
                </form>
              )}

              <div className="list" style={{ marginTop: 12 }}>
                {expenses.length === 0 && <div className="muted-text">No expenses yet</div>}
                {expenses.map((exp, idx) => (
                  <div key={exp.id} className="expense">
                    <div className="meta">
                      <div>
                        <div className="expense-name">{exp.name}</div>
                        <div className="muted">Total: ₹{exp.total} • Participants: {exp.included.length}</div>
                      </div>
                      <div className="expense-actions">
                        <button className="ghost tiny" onClick={() => editExpense(idx)}>Edit</button>
                        <button className="danger tiny" onClick={() => deleteExpense(idx)}>Delete</button>
                      </div>
                    </div>
                    <div className="details">
                      <div className="small">Paid by: {exp.payers.map((p) => `${p.name} (₹${p.amount})`).join(", ")}</div>
                      <div className="small">Shares: {exp.included.map((name) => `${name} (₹${exp.shares[name]})`).join(", ")}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside>
            <section className="card summary-card">
              <h3>Summary</h3>
              <div className="subtitle">Net balances (positive = owed, negative = owes)</div>
              <div className="balances-list">
                {people.length === 0 && <div className="muted-text">Add people to see summary</div>}
                {Object.entries(balancesForAll()).map(([name, bal]) => (
                  <div key={name} className="person-row">
                    <div>
                      <div className="person-name">{name}</div>
                      <div className="balance-amount" style={{ color: bal > 0.01 ? 'var(--accent)' : bal < -0.01 ? 'var(--danger-color)' : 'var(--muted-color)' }}>
                        Net: ₹{bal}
                      </div>
                    </div>
                    <div>
                      <button className="ghost tiny" onClick={() => setSelectedPerson(name)}>View</button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="settlements-container">
                <div className="small">Proposed settlements</div>
                {produceSettlements().length === 0 && <div className="muted-text">Nothing to settle — everyone's even</div>}
                <div className="settlements-list">
                  {produceSettlements().map((t, i) => (
                    <div key={i} className="settlement">
                      <span>{t.from}</span> <i className="fa-solid fa-arrow-right"></i> <span>{t.to}</span> <span className="amount">₹{t.amount}</span>
                    </div>
                  ))}
                </div>
              </div>
              {selectedPerson && (
                <div className="person-details-container">
                  <div className="details-header">
                    <h4>Details for: {selectedPerson}</h4>
                    <button className="ghost tiny" onClick={() => setSelectedPerson(null)}>Close</button>
                  </div>
                  <div className="muted-text">Net: ₹{balancesForAll()[selectedPerson] || 0}</div>
                  <div className="small">Relevant transactions</div>
                  <div className="settlements-list">
                    {personViewTransactions(selectedPerson).length === 0 && <div className="muted-text">No direct settlements for this person</div>}
                    {personViewTransactions(selectedPerson).map((t, i) => (
                      <div key={i} className="settlement">
                        <span>{t.from}</span> <i className="fa-solid fa-arrow-right"></i> <span>{t.to}</span> <span className="amount">₹{t.amount}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
            
          </aside>
        </div>
      </div>
    </div>
  );
}
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
