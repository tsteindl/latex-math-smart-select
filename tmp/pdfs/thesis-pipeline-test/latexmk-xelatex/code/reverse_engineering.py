import numpy as np
from sim import simulate_errors

def find_phi_fixed_budget_reverse_engineering(rng, phi, phi_max, phi_min, m_exploration, budget, safeguard=0.9):
    N_min = max(np.pi//(2*phi_max), 1)
    
    phi_hat = 0

    while phi_hat == 0:
        phi_hat = simulate_errors(rng, phi, m_exploration, N_min)
        budget_used = m_exploration * N_min
    
    N = int(np.pi//(2*phi_hat)*safeguard)
    
    remaining_budget = budget - budget_used
    if remaining_budget <= 0:
        return phi_hat, budget_used
    
    m = int(remaining_budget/N)
    phi_hat = simulate_errors(rng, phi, m, N)
    
    budget_used += N * m
    
    return phi_hat, budget_used